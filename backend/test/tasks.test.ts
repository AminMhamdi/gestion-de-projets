import { beforeEach, describe, expect, it } from 'vitest';
import { dateOffset, insertProject, insertTask, loginAs, pool, resetDb } from './helpers.js';

beforeEach(resetDb);

async function setup() {
  const chef = await loginAs('CHEF_PROJET');
  const emp = await loginAs('EMPLOYE');
  const project = await insertProject(chef.user.id, 'Projet A');
  return { chef, emp, project };
}

describe('création (RG-04, RG-05, A9)', () => {
  it('cas nominal avec valeurs par défaut', async () => {
    const { chef, emp, project } = await setup();
    const res = await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'Maquettes', dateLimite: dateOffset(5), assigneeId: emp.user.id });
    expect(res.status).toBe(201);
    expect(res.body.task).toMatchObject({ statut: 'NON_COMMENCEE', priorite: 'MOYENNE', enRetard: false, projectNom: 'Projet A' });
    expect(res.body.task.assignee.id).toBe(emp.user.id);
  });
  it('affectation optionnelle', async () => {
    const { chef, project } = await setup();
    const res = await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'Libre', dateLimite: dateOffset(1), assigneeId: '' });
    expect(res.status).toBe(201);
    expect(res.body.task.assignee).toBeNull();
  });
  it('projet obligatoire, date obligatoire', async () => {
    const { chef } = await setup();
    const res = await chef.agent.post('/api/tasks').send({ titre: 'Sans projet' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty('projectId');
    expect(res.body.error.fields).toHaveProperty('dateLimite');
  });
  it('date limite passée refusée, aujourd’hui accepté', async () => {
    const { chef, project } = await setup();
    const past = await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'Hier', dateLimite: dateOffset(-1) });
    expect(past.status).toBe(400);
    expect(past.body.error.fields.dateLimite).toBeDefined();
    const today = await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'Aujourd’hui', dateLimite: dateOffset(0) });
    expect(today.status).toBe(201);
  });
  it('affectation à un chef refusée (RG-05)', async () => {
    const { chef, project } = await setup();
    const res = await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'Mauvais', dateLimite: dateOffset(1), assigneeId: chef.user.id });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INVALID_ASSIGNEE');
  });
  it('affectation à un utilisateur inexistant refusée', async () => {
    const { chef, project } = await setup();
    const res = await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'Fantôme', dateLimite: dateOffset(1), assigneeId: '7f1c1c7e-2b8a-4a51-9a0e-0c2f4b8c9d11' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('ASSIGNEE_NOT_FOUND');
  });
  it('titre en double dans le même projet → 409, autorisé dans un autre projet', async () => {
    const { chef, project } = await setup();
    const other = await insertProject(chef.user.id, 'Projet B');
    await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'Tests', dateLimite: dateOffset(1) });
    expect((await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'TESTS', dateLimite: dateOffset(1) })).status).toBe(409);
    expect((await chef.agent.post('/api/tasks').send({ projectId: other, titre: 'Tests', dateLimite: dateOffset(1) })).status).toBe(201);
  });
  it('chef : pas de tâche dans le projet d’un autre chef', async () => {
    const { project } = await setup();
    const intruder = await loginAs('CHEF_PROJET');
    const res = await intruder.agent.post('/api/tasks').send({ projectId: project, titre: 'Intrus', dateLimite: dateOffset(1) });
    expect(res.status).toBe(404);
  });
  it('admin et employé ne créent pas de tâche', async () => {
    const { emp, project } = await setup();
    const admin = await loginAs('ADMIN');
    for (const a of [admin.agent, emp.agent]) {
      expect((await a.post('/api/tasks').send({ projectId: project, titre: 'Non', dateLimite: dateOffset(1) })).status).toBe(403);
    }
  });
});

describe('modification par le chef', () => {
  it('modifie tous les champs', async () => {
    const { chef, emp, project } = await setup();
    const t = await insertTask(project);
    const res = await chef.agent.patch(`/api/tasks/${t}`).send({ titre: 'Renommée', priorite: 'HAUTE', dateLimite: dateOffset(10), assigneeId: emp.user.id, statut: 'EN_COURS' });
    expect(res.status).toBe(200);
    expect(res.body.task).toMatchObject({ titre: 'Renommée', priorite: 'HAUTE', statut: 'EN_COURS' });
  });
  it('date déjà dépassée conservée, mais nouvelle date passée refusée', async () => {
    const { chef, project } = await setup();
    const old = dateOffset(-5);
    const t = await insertTask(project, { dateLimite: old });
    expect((await chef.agent.patch(`/api/tasks/${t}`).send({ titre: 'Titre conservé', dateLimite: old })).status).toBe(200);
    expect((await chef.agent.patch(`/api/tasks/${t}`).send({ dateLimite: dateOffset(-3) })).status).toBe(400);
    expect((await chef.agent.patch(`/api/tasks/${t}`).send({ dateLimite: dateOffset(2) })).status).toBe(200);
  });
  it('désaffectation', async () => {
    const { chef, emp, project } = await setup();
    const t = await insertTask(project, { assigneeId: emp.user.id });
    const res = await chef.agent.patch(`/api/tasks/${t}`).send({ assigneeId: null });
    expect(res.body.task.assignee).toBeNull();
  });
  it('changement de projet interdit (champ inconnu)', async () => {
    const { chef, project } = await setup();
    const other = await insertProject(chef.user.id);
    const t = await insertTask(project);
    expect((await chef.agent.patch(`/api/tasks/${t}`).send({ projectId: other })).status).toBe(400);
  });
});

describe('statut initial', () => {
  it('une tâche est toujours créée « Non commencée »', async () => {
    const { chef, project } = await setup();
    const res = await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'Déjà finie', dateLimite: dateOffset(5), statut: 'TERMINEE' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields.statut).toMatch(/Non commencée/);
  });
});

describe('statut par l’employé (RG-08)', () => {
  it('l’employé change le statut de sa tâche', async () => {
    const { emp, project } = await setup();
    const t = await insertTask(project, { assigneeId: emp.user.id });
    const res = await emp.agent.patch(`/api/tasks/${t}/status`).send({ statut: 'EN_COURS' });
    expect(res.status).toBe(200);
    expect(res.body.task.statut).toBe('EN_COURS');
  });
  it('mais pas celle d’un autre', async () => {
    const { project } = await setup();
    const other = await loginAs('EMPLOYE');
    const mine = await loginAs('EMPLOYE');
    const t = await insertTask(project, { assigneeId: other.user.id });
    expect((await mine.agent.patch(`/api/tasks/${t}/status`).send({ statut: 'TERMINEE' })).status).toBe(404);
    expect((await mine.agent.get(`/api/tasks/${t}`)).status).toBe(404);
  });
  it('ni les autres champs', async () => {
    const { emp, project } = await setup();
    const t = await insertTask(project, { assigneeId: emp.user.id });
    expect((await emp.agent.patch(`/api/tasks/${t}`).send({ titre: 'Hack' })).status).toBe(403);
    expect((await emp.agent.patch(`/api/tasks/${t}/status`).send({ statut: 'EN_COURS', priorite: 'HAUTE' })).status).toBe(400);
    expect((await emp.agent.delete(`/api/tasks/${t}`)).status).toBe(403);
  });
  it('statut hors liste refusé', async () => {
    const { emp, project } = await setup();
    const t = await insertTask(project, { assigneeId: emp.user.id });
    expect((await emp.agent.patch(`/api/tasks/${t}/status`).send({ statut: 'BLOQUEE' })).status).toBe(400);
  });
  it('l’admin ne modifie pas le statut', async () => {
    const { project } = await setup();
    const admin = await loginAs('ADMIN');
    const t = await insertTask(project);
    expect((await admin.agent.patch(`/api/tasks/${t}/status`).send({ statut: 'EN_COURS' })).status).toBe(403);
  });
  it('résumé « mes tâches »', async () => {
    const { emp, project } = await setup();
    await insertTask(project, { assigneeId: emp.user.id, statut: 'EN_COURS', dateLimite: dateOffset(-1) });
    await insertTask(project, { assigneeId: emp.user.id, statut: 'TERMINEE' });
    await insertTask(project, { statut: 'EN_COURS' });
    const res = await emp.agent.get('/api/tasks/summary/mine');
    expect(res.body).toEqual({ nonCommencees: 0, enCours: 1, terminees: 1, enRetard: 1, echeanceProche: 0 });
  });
});

describe('suppression', () => {
  it('le chef supprime une tâche de son projet', async () => {
    const { chef, project } = await setup();
    const t = await insertTask(project);
    expect((await chef.agent.delete(`/api/tasks/${t}`)).status).toBe(204);
    expect((await chef.agent.delete(`/api/tasks/${t}`)).status).toBe(404);
  });
  it('une tâche en cours ne peut pas être supprimée, une tâche terminée oui', async () => {
    const { chef, project } = await setup();
    const enCours = await insertTask(project, { statut: 'EN_COURS' });
    const res = await chef.agent.delete(`/api/tasks/${enCours}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('TASK_IN_PROGRESS');
    expect((await pool.query('SELECT 1 FROM tasks WHERE id = $1', [enCours])).rowCount).toBe(1);
    const terminee = await insertTask(project, { statut: 'TERMINEE' });
    expect((await chef.agent.delete(`/api/tasks/${terminee}`)).status).toBe(204);
  });
  it('suppression et passage « En cours » simultanés : jamais de tâche en cours supprimée', async () => {
    const { chef, project } = await setup();
    const t = await insertTask(project);
    await Promise.all([chef.agent.delete(`/api/tasks/${t}`), chef.agent.patch(`/api/tasks/${t}/status`).send({ statut: 'EN_COURS' })]);
    const { rows } = await pool.query('SELECT statut FROM tasks WHERE id = $1', [t]);
    expect(rows.length === 0 || rows[0].statut === 'EN_COURS').toBe(true);
  });
});

describe('recherche et filtres (EF-13, EF-14)', () => {
  async function seed() {
    const ctx = await setup();
    const p2 = await insertProject(ctx.chef.user.id, 'Projet B');
    await insertTask(ctx.project, { titre: 'Créer la maquette', priorite: 'HAUTE', statut: 'EN_COURS', assigneeId: ctx.emp.user.id, dateLimite: dateOffset(-3) });
    await insertTask(ctx.project, { titre: 'Rédiger les tests', priorite: 'FAIBLE', statut: 'TERMINEE', dateLimite: dateOffset(-3) });
    await insertTask(p2, { titre: 'Maquette mobile', priorite: 'MOYENNE', dateLimite: dateOffset(10) });
    return { ...ctx, p2 };
  }
  const titles = (res: { body: { items: { titre: string }[] } }) => res.body.items.map((t) => t.titre);

  it('recherche par titre insensible à la casse et aux accents', async () => {
    const { chef } = await seed();
    const res = await chef.agent.get('/api/tasks').query({ q: 'MAQUETTE' });
    expect(titles(res).sort()).toEqual(['Créer la maquette', 'Maquette mobile']);
    expect(titles(await chef.agent.get('/api/tasks').query({ q: 'creer' }))).toEqual(['Créer la maquette']);
  });
  it('les jokers SQL sont traités littéralement', async () => {
    const { chef } = await seed();
    expect((await chef.agent.get('/api/tasks').query({ q: '%' })).body.total).toBe(0);
  });
  it('filtres combinés', async () => {
    const { chef, project, emp } = await seed();
    expect((await chef.agent.get('/api/tasks').query({ projectId: project })).body.total).toBe(2);
    expect(titles(await chef.agent.get('/api/tasks').query({ statut: 'TERMINEE' }))).toEqual(['Rédiger les tests']);
    expect(titles(await chef.agent.get('/api/tasks').query({ priorite: 'HAUTE', projectId: project }))).toEqual(['Créer la maquette']);
    expect(titles(await chef.agent.get('/api/tasks').query({ assigneeId: emp.user.id }))).toEqual(['Créer la maquette']);
    expect((await chef.agent.get('/api/tasks').query({ assigneeId: 'none' })).body.total).toBe(2);
    expect(titles(await chef.agent.get('/api/tasks').query({ dateFrom: dateOffset(0) }))).toEqual(['Maquette mobile']);
    expect(titles(await chef.agent.get('/api/tasks').query({ overdue: 'true' }))).toEqual(['Créer la maquette']);
  });
  it('tri et pagination', async () => {
    const { chef } = await seed();
    const res = await chef.agent.get('/api/tasks').query({ sort: 'priorite', order: 'desc', pageSize: 2, page: 1 });
    expect(res.body.total).toBe(3);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items[0].priorite).toBe('HAUTE');
    const page2 = await chef.agent.get('/api/tasks').query({ sort: 'priorite', order: 'desc', pageSize: 2, page: 2 });
    expect(page2.body.items).toHaveLength(1);
    const beyond = await chef.agent.get('/api/tasks').query({ pageSize: 2, page: 9 });
    expect(beyond.body).toMatchObject({ items: [], total: 3 });
  });
  it('paramètres invalides → 400', async () => {
    const { chef } = await seed();
    expect((await chef.agent.get('/api/tasks').query({ statut: 'X' })).status).toBe(400);
    expect((await chef.agent.get('/api/tasks').query({ dateFrom: '2027-02-30' })).status).toBe(400);
    expect((await chef.agent.get('/api/tasks').query({ sort: 'password_hash' })).status).toBe(400);
  });
  it('périmètre : l’employé ne voit que ses tâches', async () => {
    const { emp } = await seed();
    expect(titles(await emp.agent.get('/api/tasks'))).toEqual(['Créer la maquette']);
  });
  it('périmètre : un autre chef ne voit rien', async () => {
    await seed();
    const other = await loginAs('CHEF_PROJET');
    expect((await other.agent.get('/api/tasks')).body.total).toBe(0);
  });
  it('performance : filtrage sur 5 000 tâches en moins de 2 s', async () => {
    const { chef, project } = await setup();
    await pool.query(
      `INSERT INTO tasks (project_id, titre, priorite, statut, date_limite)
       SELECT $1, 'Tâche de charge ' || g, (ARRAY['FAIBLE','MOYENNE','HAUTE'])[1 + g % 3]::task_priority,
              (ARRAY['NON_COMMENCEE','EN_COURS','TERMINEE'])[1 + g % 3]::task_status, CURRENT_DATE + (g % 60 - 30)
         FROM generate_series(1, 5000) g`,
      [project],
    );
    const start = performance.now();
    const res = await chef.agent.get('/api/tasks').query({ q: 'charge 12', priorite: 'HAUTE', overdue: 'true', sort: 'dateLimite' });
    const ms = performance.now() - start;
    expect(res.status).toBe(200);
    expect(ms).toBeLessThan(2000);
  });
});
