/** Sécurité : révocation à la déconnexion, caractère NUL, en-têtes, vérifications de disponibilité. */
import { beforeEach, describe, expect, it } from 'vitest';
import { app, createUser, insertProject, insertTask, loginAs, PASSWORD, request, resetDb } from './helpers.js';

beforeEach(resetDb);

describe('session', () => {
  it('la déconnexion révoque le jeton même s’il a été copié', async () => {
    const { email } = await createUser('EMPLOYE');
    const login = await request(app).post('/api/auth/login').send({ email, password: PASSWORD });
    const cookie = login.headers['set-cookie'] as unknown as string[];
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(200);
    expect((await request(app).post('/api/auth/logout').set('Cookie', cookie)).status).toBe(204);
    const after = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(after.status).toBe(401);
  });
  it('jeton falsifié refusé', async () => {
    const res = await request(app).get('/api/auth/me').set('Cookie', ['gp_session=eyJhbGciOiJub25lIn0.e30.']);
    expect(res.status).toBe(401);
  });
  it('les réponses ne contiennent jamais le hash du mot de passe', async () => {
    const admin = await loginAs('ADMIN');
    const res = await admin.agent.get('/api/users');
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash|\$2[aby]\$/i);
  });
});

describe('caractère NUL', () => {
  it('refusé dans le corps avec un message clair', async () => {
    const chef = await loginAs('CHEF_PROJET');
    const res = await chef.agent.post('/api/projects').send({ nom: 'Projet\u0000X' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/caractère nul/);
  });
  it('refusé dans la recherche', async () => {
    const chef = await loginAs('CHEF_PROJET');
    expect((await chef.agent.get('/api/projects?q=a%00b')).status).toBe(400);
  });
});

describe('en-têtes de sécurité', () => {
  it('CSP, anti-iframe, pas de cache sur l’API', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['content-security-policy']).toMatch(/frame-ancestors 'none'/);
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});

describe('vérifications de disponibilité', () => {
  it('nom de projet : insensible à la casse et aux espaces, exclusion de soi-même', async () => {
    const chef = await loginAs('CHEF_PROJET');
    const id = await insertProject(chef.user.id, 'Refonte Site');
    expect((await chef.agent.get('/api/projects/name-available?nom=%20refonte%20site%20')).body.available).toBe(false);
    expect((await chef.agent.get(`/api/projects/name-available?nom=Refonte%20Site&excludeId=${id}`)).body.available).toBe(true);
    expect((await chef.agent.get('/api/projects/name-available?nom=Autre')).body.available).toBe(true);
  });
  it('titre de tâche : limité aux projets du chef', async () => {
    const chef = await loginAs('CHEF_PROJET');
    const other = await loginAs('CHEF_PROJET');
    const project = await insertProject(chef.user.id);
    await insertTask(project, { titre: 'Maquette' });
    expect((await chef.agent.get(`/api/tasks/title-available?projectId=${project}&titre=maquette`)).body.available).toBe(false);
    const foreign = await other.agent.get(`/api/tasks/title-available?projectId=${project}&titre=maquette`);
    expect([403, 404]).toContain(foreign.status);
  });
  it('e-mail : réservé à l’administrateur', async () => {
    const admin = await loginAs('ADMIN');
    const emp = await loginAs('EMPLOYE');
    expect((await admin.agent.get(`/api/users/email-available?email=${encodeURIComponent(emp.user.email.toUpperCase())}`)).body.available).toBe(false);
    expect((await emp.agent.get('/api/users/email-available?email=x@y.tn')).status).toBe(403);
    expect((await request(app).get('/api/users/email-available?email=x@y.tn')).status).toBe(401);
  });
  it('employé : aucun accès aux vérifications du chef', async () => {
    const emp = await loginAs('EMPLOYE');
    expect((await emp.agent.get('/api/projects/name-available?nom=X')).status).toBe(403);
  });
});
