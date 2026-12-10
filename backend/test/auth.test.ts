import jwt from 'jsonwebtoken';
import { beforeEach, describe, expect, it } from 'vitest';
import { app, createUser, loginAs, PASSWORD, pool, request, resetDb } from './helpers.js';

beforeEach(resetDb);

describe('POST /api/auth/login', () => {
  it('connecte avec des identifiants valides et pose un cookie httpOnly', async () => {
    const u = await createUser('EMPLOYE');
    const res = await request(app).post('/api/auth/login').send({ email: u.email.toUpperCase(), password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(u.email);
    expect(res.body.user).not.toHaveProperty('password_hash');
    expect(res.body.user).not.toHaveProperty('passwordHash');
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/gp_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);
  });

  it('même message pour un mauvais mot de passe et un compte inexistant', async () => {
    const u = await createUser('EMPLOYE');
    const a = await request(app).post('/api/auth/login').send({ email: u.email, password: 'faux12345' });
    const b = await request(app).post('/api/auth/login').send({ email: 'inconnu@test.tn', password: 'faux12345' });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error.message).toBe(b.body.error.message);
    expect(a.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('champs vides → 400 avec détails par champ', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: '', password: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty('email');
    expect(res.body.error.fields).toHaveProperty('password');
  });

  it('JSON invalide → 400', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('formulaire non JSON refusé (415)', async () => {
    const res = await request(app).post('/api/auth/login').type('form').send('email=a@b.tn&password=x');
    expect(res.status).toBe(415);
  });

  it('tentative d’injection SQL traitée comme une simple valeur', async () => {
    await createUser('ADMIN');
    const res = await request(app).post('/api/auth/login').send({ email: "' OR 1=1 --@x.tn", password: "' OR '1'='1" });
    expect([400, 401]).toContain(res.status);
  });
});

describe('session', () => {
  it('GET /me sans cookie → 401', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('GET /me avec session valide', async () => {
    const { agent, user } = await loginAs('CHEF_PROJET');
    const res = await agent.get('/api/auth/me');
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(user.id);
  });

  it('jeton expiré → 401 SESSION_EXPIRED', async () => {
    const u = await createUser('EMPLOYE');
    const token = jwt.sign({ sv: 0 }, process.env.JWT_SECRET!, { subject: u.id, expiresIn: -10 });
    const res = await request(app).get('/api/auth/me').set('Cookie', `gp_session=${token}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('SESSION_EXPIRED');
  });

  it('jeton signé avec un autre secret → 401', async () => {
    const u = await createUser('ADMIN');
    const token = jwt.sign({ sv: 0 }, 'autre-secret-autre-secret-autre-secret', { subject: u.id });
    const res = await request(app).get('/api/auth/me').set('Cookie', `gp_session=${token}`);
    expect(res.status).toBe(401);
  });

  it('jeton "alg: none" refusé', async () => {
    const u = await createUser('ADMIN');
    const token = jwt.sign({ sv: 0 }, '', { subject: u.id, algorithm: 'none' });
    const res = await request(app).get('/api/auth/me').set('Cookie', `gp_session=${token}`);
    expect(res.status).toBe(401);
  });

  it('changement de mot de passe → sessions existantes révoquées', async () => {
    const { agent, user } = await loginAs('EMPLOYE');
    await pool.query('UPDATE users SET session_version = session_version + 1 WHERE id = $1', [user.id]);
    const res = await agent.get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('logout efface le cookie', async () => {
    const { agent } = await loginAs('EMPLOYE');
    expect((await agent.post('/api/auth/logout')).status).toBe(204);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('aucune information sensible dans les en-têtes', async () => {
    const res = await request(app).get('/api/health');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['content-security-policy']).toBeDefined();
  });

  it('route inconnue → 404 JSON', async () => {
    const res = await request(app).get('/api/inexistant');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('ROUTE_NOT_FOUND');
  });
});
