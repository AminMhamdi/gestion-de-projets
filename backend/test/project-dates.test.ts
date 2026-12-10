import { beforeEach, describe, expect, it } from 'vitest';
import { addYearsISO } from '@gp/shared';
import { dateOffset, loginAs, pool, resetDb } from './helpers.js';

beforeEach(resetDb);

// Un projet ne peut pas être créé avec un début passé : on le recule ensuite en base si besoin.
async function chefWithProject(debut = dateOffset(-10), fin = dateOffset(30)) {
  const chef = await loginAs('CHEF_PROJET');
  const res = await chef.agent.post('/api/projects').send({ nom: 'Projet daté', dateDebut: debut > dateOffset(0) ? debut : dateOffset(0), dateFin: fin });
  expect(res.status).toBe(201);
  if (debut < dateOffset(0)) {
    await pool.query('UPDATE projects SET date_debut = $1 WHERE id = $2', [debut, res.body.project.id]);
    res.body.project.dateDebut = debut;
  }
  return { chef, project: res.body.project };
}

describe('création', () => {
  it('dates obligatoires, renvoyées et période correcte', async () => {
    const chef = await loginAs('CHEF_PROJET');
    const missing = await chef.agent.post('/api/projects').send({ nom: 'Sans dates' });
    expect(missing.status).toBe(400);
    expect(missing.body.error.fields.dateDebut).toMatch(/obligatoire/);
    expect(missing.body.error.fields.dateFin).toMatch(/obligatoire/);
    const { project } = await chefWithProject(dateOffset(3), dateOffset(20));
    expect(project.dateDebut).toBe(dateOffset(3));
    expect(project.dateFin).toBe(dateOffset(20));
    expect(project.finDepassee).toBe(false);
  });
  it('fin avant le début refusée', async () => {
    const chef = await loginAs('CHEF_PROJET');
    const res = await chef.agent.post('/api/projects').send({ nom: 'Inversé', dateDebut: dateOffset(10), dateFin: dateOffset(5) });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.dateFin).toMatch(/postérieure ou égale/);
  });
  it('début aujourd’hui accepté, début dans le passé refusé', async () => {
    const chef = await loginAs('CHEF_PROJET');
    const past = await chef.agent.post('/api/projects').send({ nom: 'Hier', dateDebut: dateOffset(-1), dateFin: dateOffset(10) });
    expect(past.status).toBe(400);
    expect(past.body.error.fields.dateDebut).toMatch(/aujourd'hui ou une date future/);
    expect((await chef.agent.post('/api/projects').send({ nom: 'Aujourd’hui', dateDebut: dateOffset(0), dateFin: dateOffset(10) })).status).toBe(201);
  });
  it('fin dans le passé refusée, années absurdes refusées', async () => {
    const chef = await loginAs('CHEF_PROJET');
    expect((await chef.agent.post('/api/projects').send({ nom: 'Fini', dateDebut: dateOffset(-20), dateFin: dateOffset(-1) })).status).toBe(400);
    const far = await chef.agent.post('/api/projects').send({ nom: 'Loin', dateDebut: dateOffset(0), dateFin: addYearsISO(dateOffset(1), 5) });
    expect(far.status).toBe(400);
    expect(far.body.error.fields.dateFin).toMatch(/Vérifiez l'année/);
    const old = await chef.agent.post('/api/projects').send({ nom: 'Ancien', dateDebut: addYearsISO(dateOffset(-1), -5), dateFin: dateOffset(5) });
    expect(old.status).toBe(400);
    expect(old.body.error.fields.dateDebut).toMatch(/Vérifiez l'année/);
    expect((await chef.agent.post('/api/projects').send({ nom: 'Impossible', dateDebut: '2026-02-30', dateFin: dateOffset(5) })).status).toBe(400);
  });
  it('la base refuse une période inversée même hors API', async () => {
    const chef = await loginAs('CHEF_PROJET');
    await expect(
      pool.query(`INSERT INTO projects (nom, chef_id, date_debut, date_fin) VALUES ('X SQL', $1, CURRENT_DATE, CURRENT_DATE - 1)`, [chef.user.id]),
    ).rejects.toThrow();
  });
});

describe('tâches dans la période du projet', () => {
  it('date limite après la fin du projet refusée avec la période dans le message', async () => {
    const { chef, project } = await chefWithProject(dateOffset(-10), dateOffset(30));
    const res = await chef.agent.post('/api/tasks').send({ projectId: project.id, titre: 'Trop tard', dateLimite: dateOffset(31) });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.dateLimite).toMatch(/période du projet/);
    expect((await chef.agent.post('/api/tasks').send({ projectId: project.id, titre: 'Pile', dateLimite: dateOffset(30) })).status).toBe(201);
  });
  it('date limite avant le début du projet refusée', async () => {
    const { chef, project } = await chefWithProject(dateOffset(5), dateOffset(30));
    const res = await chef.agent.post('/api/tasks').send({ projectId: project.id, titre: 'Trop tôt', dateLimite: dateOffset(2) });
    expect(res.status).toBe(400);
  });
  it('modification de date limite hors période refusée', async () => {
    const { chef, project } = await chefWithProject();
    const t = await chef.agent.post('/api/tasks').send({ projectId: project.id, titre: 'Tâche', dateLimite: dateOffset(10) });
    expect((await chef.agent.patch(`/api/tasks/${t.body.task.id}`).send({ dateLimite: dateOffset(40) })).status).toBe(400);
  });
});

describe('modification de la période', () => {
  it('la période doit couvrir les tâches existantes', async () => {
    const { chef, project } = await chefWithProject(dateOffset(-10), dateOffset(30));
    await chef.agent.post('/api/tasks').send({ projectId: project.id, titre: 'Échéance 20', dateLimite: dateOffset(20) });
    const shorter = await chef.agent.patch(`/api/projects/${project.id}`).send({ dateFin: dateOffset(15) });
    expect(shorter.status).toBe(400);
    expect(shorter.body.error.fields.dateFin).toMatch(/date limite au/);
    const later = await chef.agent.patch(`/api/projects/${project.id}`).send({ dateDebut: dateOffset(25) });
    expect(later.status).toBe(400);
    const ok = await chef.agent.patch(`/api/projects/${project.id}`).send({ dateFin: dateOffset(60) });
    expect(ok.status).toBe(200);
    expect(ok.body.project.dateFin).toBe(dateOffset(60));
  });
  it('nouvelle fin dans le passé ou avant le début refusée', async () => {
    const { chef, project } = await chefWithProject(dateOffset(-10), dateOffset(30));
    expect((await chef.agent.patch(`/api/projects/${project.id}`).send({ dateFin: dateOffset(-1) })).status).toBe(400);
    expect((await chef.agent.patch(`/api/projects/${project.id}`).send({ dateDebut: dateOffset(40) })).status).toBe(400);
  });
  it('« fin dépassée » signalée pour un projet non terminé', async () => {
    const { chef, project } = await chefWithProject(dateOffset(-10), dateOffset(30));
    await pool.query(`UPDATE projects SET date_fin = CURRENT_DATE - 1 WHERE id = $1`, [project.id]);
    const res = await chef.agent.get(`/api/projects/${project.id}`);
    expect(res.body.project.finDepassee).toBe(true);
  });
});

describe('projet ancien', () => {
  it('un projet commencé il y a plus de 5 ans reste modifiable (seules les dates changées sont bornées)', async () => {
    const { chef, project } = await chefWithProject();
    await pool.query(`UPDATE projects SET date_debut = CURRENT_DATE - interval '6 years' WHERE id = $1`, [project.id]);
    const res = await chef.agent.patch(`/api/projects/${project.id}`).send({ dateFin: dateOffset(60) });
    expect(res.status).toBe(200);
    expect(res.body.project.dateFin).toBe(dateOffset(60));
  });
});
