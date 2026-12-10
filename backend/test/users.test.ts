import { beforeEach, describe, expect, it } from 'vitest';
import { dateOffset, insertProject, insertTask, loginAs, pool, PASSWORD, request, app, resetDb } from './helpers.js';

beforeEach(resetDb);

const valid = { prenom: 'Sami', nom: 'Trabelsi', email: 'sami@test.tn', role: 'EMPLOYE', password: 'Secret123' };

describe('gestion des utilisateurs — permissions', () => {
  it('chef et employé n’accèdent pas à la gestion des comptes', async () => {
    for (const role of ['CHEF_PROJET', 'EMPLOYE'] as const) {
      const { agent } = await loginAs(role);
      expect((await agent.get('/api/users')).status).toBe(403);
      expect((await agent.post('/api/users').send(valid)).status).toBe(403);
    }
  });
  it('non connecté → 401', async () => {
    expect((await request(app).get('/api/users')).status).toBe(401);
  });
  it('le chef peut lister les employés (champs minimaux)', async () => {
    const { agent } = await loginAs('CHEF_PROJET');
    await loginAs('EMPLOYE');
    const res = await agent.get('/api/users/employees');
    expect(res.status).toBe(200);
    expect(res.body.items).toHaveLength(1);
    expect(Object.keys(res.body.items[0]).sort()).toEqual(['id', 'nom', 'prenom']);
  });
  it('l’employé ne peut pas lister les employés', async () => {
    const { agent } = await loginAs('EMPLOYE');
    expect((await agent.get('/api/users/employees')).status).toBe(403);
  });
});

describe('création et modification', () => {
  it('crée un employé, sans jamais renvoyer le hash', async () => {
    const { agent } = await loginAs('ADMIN');
    const res = await agent.post('/api/users').send(valid);
    expect(res.status).toBe(201);
    expect(JSON.stringify(res.body)).not.toMatch(/\$2[aby]\$/);
    const login = await request(app).post('/api/auth/login').send({ email: valid.email, password: valid.password });
    expect(login.status).toBe(200);
  });
  it('e-mail en double (casse différente) → 409', async () => {
    const { agent } = await loginAs('ADMIN');
    await agent.post('/api/users').send(valid);
    const res = await agent.post('/api/users').send({ ...valid, email: 'SAMI@test.tn' });
    expect(res.status).toBe(409);
    expect(res.body.error.fields.email).toBeDefined();
  });
  it('soumissions simultanées : un seul compte créé', async () => {
    const { agent } = await loginAs('ADMIN');
    const results = await Promise.all([1, 2, 3].map(() => agent.post('/api/users').send(valid)));
    expect(results.filter((r) => r.status === 201)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(2);
  });
  it('refuse de créer un administrateur', async () => {
    const { agent } = await loginAs('ADMIN');
    expect((await agent.post('/api/users').send({ ...valid, role: 'ADMIN' })).status).toBe(400);
  });
  it('refuse les champs inconnus (pas d’injection de password_hash)', async () => {
    const { agent } = await loginAs('ADMIN');
    const created = await agent.post('/api/users').send(valid);
    const res = await agent.patch(`/api/users/${created.body.user.id}`).send({ password_hash: 'x' });
    expect(res.status).toBe(400);
  });
  it('réinitialisation du mot de passe : ancien refusé, nouveau accepté', async () => {
    const { agent } = await loginAs('ADMIN');
    const created = await agent.post('/api/users').send(valid);
    const res = await agent.patch(`/api/users/${created.body.user.id}`).send({ password: 'Nouveau456' });
    expect(res.status).toBe(200);
    expect((await request(app).post('/api/auth/login').send({ email: valid.email, password: valid.password })).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({ email: valid.email, password: 'Nouveau456' })).status).toBe(200);
  });
  it('les comptes administrateurs ne sont pas modifiables depuis l’API', async () => {
    const { agent } = await loginAs('ADMIN');
    const { user: other } = await loginAs('ADMIN');
    expect((await agent.patch(`/api/users/${other.id}`).send({ nom: 'X' })).status).toBe(403);
    expect((await agent.delete(`/api/users/${other.id}`)).status).toBe(403);
  });
  it('identifiant mal formé → 400', async () => {
    const { agent } = await loginAs('ADMIN');
    expect((await agent.patch('/api/users/123').send({ nom: 'X' })).status).toBe(400);
  });
  it('changement de rôle bloqué pour un employé ayant des tâches (A11)', async () => {
    const { agent } = await loginAs('ADMIN');
    const { user: chef } = await loginAs('CHEF_PROJET');
    const { user: emp } = await loginAs('EMPLOYE');
    const p = await insertProject(chef.id);
    await insertTask(p, { assigneeId: emp.id });
    const res = await agent.patch(`/api/users/${emp.id}`).send({ role: 'CHEF_PROJET' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ROLE_CHANGE_BLOCKED');
  });
  it('changement de rôle révoque la session', async () => {
    const { agent } = await loginAs('ADMIN');
    const { agent: empAgent, user: emp } = await loginAs('EMPLOYE');
    expect((await agent.patch(`/api/users/${emp.id}`).send({ role: 'CHEF_PROJET' })).status).toBe(200);
    expect((await empAgent.get('/api/auth/me')).status).toBe(401);
  });
});

describe('suppression (RG-06, A3, A4)', () => {
  it('bloquée si l’employé a une tâche En cours', async () => {
    const { agent } = await loginAs('ADMIN');
    const { user: chef } = await loginAs('CHEF_PROJET');
    const { user: emp } = await loginAs('EMPLOYE');
    const p = await insertProject(chef.id);
    await insertTask(p, { assigneeId: emp.id, statut: 'EN_COURS', titre: 'Intégration' });
    const check = await agent.get(`/api/users/${emp.id}/deletion-check`);
    expect(check.body.allowed).toBe(false);
    expect(check.body.tachesEnCours[0].titre).toBe('Intégration');
    const res = await agent.delete(`/api/users/${emp.id}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('USER_HAS_TASKS_IN_PROGRESS');
    expect((await pool.query('SELECT 1 FROM users WHERE id = $1', [emp.id])).rowCount).toBe(1);
  });
  it('autorisée sinon : les tâches restantes deviennent non assignées', async () => {
    const { agent } = await loginAs('ADMIN');
    const { user: chef } = await loginAs('CHEF_PROJET');
    const { user: emp } = await loginAs('EMPLOYE');
    const p = await insertProject(chef.id);
    const t1 = await insertTask(p, { assigneeId: emp.id, statut: 'NON_COMMENCEE' });
    const t2 = await insertTask(p, { assigneeId: emp.id, statut: 'TERMINEE' });
    const check = await agent.get(`/api/users/${emp.id}/deletion-check`);
    expect(check.body).toMatchObject({ allowed: true, tachesADesaffecter: 2 });
    const res = await agent.delete(`/api/users/${emp.id}`);
    expect(res.status).toBe(200);
    expect(res.body.tachesDesaffectees).toBe(2);
    const { rows } = await pool.query('SELECT assignee_id FROM tasks WHERE id = ANY($1)', [[t1, t2]]);
    expect(rows.every((r) => r.assignee_id === null)).toBe(true);
  });
  it('chef dirigeant un projet : suppression bloquée', async () => {
    const { agent } = await loginAs('ADMIN');
    const { user: chef } = await loginAs('CHEF_PROJET');
    await insertProject(chef.id);
    const res = await agent.delete(`/api/users/${chef.id}`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CHEF_HAS_PROJECTS');
  });
  it('double suppression → 404 la seconde fois', async () => {
    const { agent } = await loginAs('ADMIN');
    const { user: emp } = await loginAs('EMPLOYE');
    expect((await agent.delete(`/api/users/${emp.id}`)).status).toBe(200);
    expect((await agent.delete(`/api/users/${emp.id}`)).status).toBe(404);
  });
  it('une session d’un compte supprimé est refusée', async () => {
    const { agent } = await loginAs('ADMIN');
    const { agent: empAgent, user: emp } = await loginAs('EMPLOYE');
    await agent.delete(`/api/users/${emp.id}`);
    expect((await empAgent.get('/api/auth/me')).status).toBe(401);
  });
  it('le trigger SQL bloque aussi une suppression directe (filet de sécurité)', async () => {
    const { user: chef } = await loginAs('CHEF_PROJET');
    const { user: emp } = await loginAs('EMPLOYE');
    const p = await insertProject(chef.id);
    await insertTask(p, { assigneeId: emp.id, statut: 'EN_COURS', dateLimite: dateOffset(3) });
    await expect(pool.query('DELETE FROM users WHERE id = $1', [emp.id])).rejects.toThrow(/tâches en cours/);
  });
  it('recherche d’utilisateurs sans accent', async () => {
    const { agent } = await loginAs('ADMIN');
    await agent.post('/api/users').send({ ...valid, prenom: 'Hélène', nom: 'Gharbi', email: 'h@test.tn' });
    const res = await agent.get('/api/users').query({ q: 'helene' });
    expect(res.body.items.map((u: { email: string }) => u.email)).toEqual(['h@test.tn']);
  });
});
void PASSWORD;
