import { beforeEach, describe, expect, it } from 'vitest';
import { app, dateOffset, insertProject, insertTask, loginAs, pool, request, resetDb, projectDates } from './helpers.js';

beforeEach(resetDb);

describe('création et unicité (RG-02)', () => {
  it('le chef crée un projet dont il devient responsable, statut Non commencé', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    const res = await agent.post('/api/projects').send({ ...projectDates(), nom: '  Refonte   site ', description: '' });
    expect(res.status).toBe(201);
    expect(res.body.project).toMatchObject({ nom: 'Refonte site', description: null, statut: 'NON_COMMENCE', avancement: 0, totalTaches: 0 });
    expect(res.body.project.chef.id).toBe(user.id);
  });
  it('nom en double (casse, espaces) → 409, même chez un autre chef', async () => {
    const { agent } = await loginAs('CHEF_PROJET');
    const { agent: other } = await loginAs('CHEF_PROJET');
    await agent.post('/api/projects').send({ ...projectDates(), nom: 'Refonte site' });
    const res = await other.post('/api/projects').send({ ...projectDates(), nom: 'REFONTE  SITE' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PROJECT_NAME_TAKEN');
  });
  it('soumissions répétées simultanées : un seul projet', async () => {
    const { agent } = await loginAs('CHEF_PROJET');
    const rs = await Promise.all([1, 2, 3, 4].map(() => agent.post('/api/projects').send({ ...projectDates(), nom: 'ERP' })));
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect((await pool.query('SELECT 1 FROM projects')).rowCount).toBe(1);
  });
  it('valeurs limites du nom', async () => {
    const { agent } = await loginAs('CHEF_PROJET');
    expect((await agent.post('/api/projects').send({ ...projectDates(), nom: 'ab' })).status).toBe(400);
    expect((await agent.post('/api/projects').send({ ...projectDates(), nom: 'a'.repeat(101) })).status).toBe(400);
    expect((await agent.post('/api/projects').send({ ...projectDates(), nom: 'a'.repeat(100) })).status).toBe(201);
    expect((await agent.post('/api/projects').send({})).status).toBe(400);
  });
  it('admin et employé ne peuvent pas créer de projet', async () => {
    for (const role of ['ADMIN', 'EMPLOYE'] as const) {
      const { agent } = await loginAs(role);
      expect((await agent.post('/api/projects').send({ ...projectDates(), nom: 'Interdit' })).status).toBe(403);
    }
  });
  it('contenu HTML stocké tel quel (échappé à l’affichage), pas interprété', async () => {
    const { agent } = await loginAs('CHEF_PROJET');
    const res = await agent.post('/api/projects').send({ ...projectDates(), nom: '<script>alert(1)</script>' });
    expect(res.status).toBe(201);
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });
});

describe('visibilité par rôle (RG-07, A2)', () => {
  it('chef : ses projets seulement ; un autre projet est introuvable', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    const { user: other } = await loginAs('CHEF_PROJET');
    const mine = await insertProject(user.id, 'Le mien');
    const theirs = await insertProject(other.id, 'Le sien');
    const list = await agent.get('/api/projects');
    expect(list.body.items.map((p: { id: string }) => p.id)).toEqual([mine]);
    expect((await agent.get(`/api/projects/${theirs}`)).status).toBe(404);
    expect((await agent.patch(`/api/projects/${theirs}`).send({ nom: 'Piraté' })).status).toBe(404);
    expect((await agent.delete(`/api/projects/${theirs}`)).status).toBe(404);
  });
  it('employé : uniquement les projets où il a une tâche', async () => {
    const { user: chef } = await loginAs('CHEF_PROJET');
    const { agent, user: emp } = await loginAs('EMPLOYE');
    const p1 = await insertProject(chef.id, 'Avec moi');
    const p2 = await insertProject(chef.id, 'Sans moi');
    await insertTask(p1, { assigneeId: emp.id });
    const list = await agent.get('/api/projects');
    expect(list.body.items.map((p: { id: string }) => p.id)).toEqual([p1]);
    expect((await agent.get(`/api/projects/${p2}`)).status).toBe(404);
  });
  it('admin : tous les projets, en lecture seule', async () => {
    const { agent } = await loginAs('ADMIN');
    const { user: chef } = await loginAs('CHEF_PROJET');
    const p = await insertProject(chef.id);
    expect((await agent.get('/api/projects')).body.items).toHaveLength(1);
    expect((await agent.patch(`/api/projects/${p}`).send({ nom: 'Nouveau' })).status).toBe(403);
    expect((await agent.delete(`/api/projects/${p}`)).status).toBe(403);
  });
  it('recherche par nom', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    await insertProject(user.id, 'Application mobile');
    await insertProject(user.id, 'Intranet');
    const res = await agent.get('/api/projects').query({ q: 'mobi' });
    expect(res.body.items).toHaveLength(1);
  });
});

describe('statut calculé (RG-01) de bout en bout', () => {
  it('suit l’état des tâches', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    const p = await insertProject(user.id);
    const get = async () => (await agent.get(`/api/projects/${p}`)).body.project;
    expect((await get()).statut).toBe('NON_COMMENCE');
    const t1 = await insertTask(p);
    const t2 = await insertTask(p);
    expect((await get()).statut).toBe('NON_COMMENCE');
    await agent.patch(`/api/tasks/${t1}/status`).send({ statut: 'EN_COURS' });
    expect((await get()).statut).toBe('EN_COURS');
    await agent.patch(`/api/tasks/${t1}/status`).send({ statut: 'TERMINEE' });
    expect(await get()).toMatchObject({ statut: 'EN_COURS', avancement: 50 });
    await agent.patch(`/api/tasks/${t2}/status`).send({ statut: 'TERMINEE' });
    expect(await get()).toMatchObject({ statut: 'TERMINE', avancement: 100 });
    await agent.patch(`/api/tasks/${t2}/status`).send({ statut: 'NON_COMMENCEE' });
    expect((await get()).statut).toBe('EN_COURS');
  });
  it('compte les tâches en retard', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    const p = await insertProject(user.id);
    await insertTask(p, { dateLimite: dateOffset(-2) });
    await insertTask(p, { dateLimite: dateOffset(-2), statut: 'TERMINEE' });
    await insertTask(p, { dateLimite: dateOffset(0) });
    expect((await agent.get(`/api/projects/${p}`)).body.project.tachesEnRetard).toBe(1);
  });
});

describe('modification et suppression (RG-03)', () => {
  it('modifie nom et description', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    const p = await insertProject(user.id, 'Ancien');
    const res = await agent.patch(`/api/projects/${p}`).send({ nom: 'Nouveau nom', description: 'Texte' });
    expect(res.body.project).toMatchObject({ nom: 'Nouveau nom', description: 'Texte' });
  });
  it('renommage vers un nom existant → 409', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    await insertProject(user.id, 'Alpha');
    const p = await insertProject(user.id, 'Beta');
    expect((await agent.patch(`/api/projects/${p}`).send({ nom: 'alpha' })).status).toBe(409);
  });
  it('modification vide → 400', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    const p = await insertProject(user.id);
    expect((await agent.patch(`/api/projects/${p}`).send({})).status).toBe(400);
  });
  it('suppression refusée si une tâche est en cours', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    const p = await insertProject(user.id);
    await insertTask(p, { statut: 'TERMINEE' });
    await insertTask(p, { statut: 'EN_COURS' });
    const res = await agent.delete(`/api/projects/${p}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PROJECT_NOT_FINISHED');
    expect(res.body.error.message).toMatch(/1 en cours/);
  });
  it('suppression refusée si une tâche n’est pas commencée', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    const p = await insertProject(user.id);
    await insertTask(p);
    expect((await agent.delete(`/api/projects/${p}`)).status).toBe(409);
  });
  it('suppression d’un projet terminé : ses tâches et leur historique partent avec lui', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    const p = await insertProject(user.id);
    const t = await insertTask(p, { statut: 'TERMINEE' });
    await insertTask(p, { statut: 'TERMINEE' });
    await pool.query(`INSERT INTO task_history (task_id, auteur_label, action) VALUES ($1, 'Test', 'STATUT')`, [t]);
    expect((await agent.delete(`/api/projects/${p}`)).status).toBe(204);
    const { rows } = await pool.query('SELECT (SELECT count(*) FROM tasks WHERE project_id = $1)::int AS t, (SELECT count(*) FROM task_history WHERE task_id = $2)::int AS h', [p, t]);
    expect(rows[0]).toEqual({ t: 0, h: 0 });
  });
  it('suppression et réouverture d’une tâche simultanées : jamais de tâche en cours supprimée', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    const p = await insertProject(user.id);
    const t = await insertTask(p, { statut: 'TERMINEE' });
    await Promise.all([agent.delete(`/api/projects/${p}`), agent.patch(`/api/tasks/${t}/status`).send({ statut: 'EN_COURS' })]);
    const { rows } = await pool.query('SELECT (SELECT count(*) FROM projects WHERE id = $1)::int AS p, (SELECT statut FROM tasks WHERE id = $2) AS s', [p, t]);
    expect([{ p: 0, s: null }, { p: 1, s: 'EN_COURS' }]).toContainEqual(rows[0]);
  });
  it('suppression d’un projet vide', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    const p = await insertProject(user.id);
    expect((await agent.delete(`/api/projects/${p}`)).status).toBe(204);
    expect((await agent.get(`/api/projects/${p}`)).status).toBe(404);
  });
  it('la base refuse elle-même la suppression d’un projet non vide', async () => {
    const { user } = await loginAs('CHEF_PROJET');
    const p = await insertProject(user.id);
    await insertTask(p);
    await expect(pool.query('DELETE FROM projects WHERE id = $1', [p])).rejects.toThrow();
  });
  it('suppression et création de tâche concurrentes : jamais de tâche orpheline', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    const p = await insertProject(user.id);
    await Promise.all([
      agent.delete(`/api/projects/${p}`),
      agent.post('/api/tasks').send({ projectId: p, titre: 'Course', dateLimite: dateOffset(3) }),
    ]);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM tasks t LEFT JOIN projects p ON p.id = t.project_id WHERE p.id IS NULL');
    expect(rows[0].n).toBe(0);
  });
});
void app; void request;
