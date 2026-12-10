import { beforeEach, describe, expect, it } from 'vitest';
import { dateOffset, insertProject, insertTask, loginAs, resetDb } from './helpers.js';

beforeEach(resetDb);

describe('GET /api/dashboard', () => {
  it('admin : indicateurs globaux exacts', async () => {
    const admin = await loginAs('ADMIN');
    const c1 = await loginAs('CHEF_PROJET');
    const c2 = await loginAs('CHEF_PROJET');
    const p1 = await insertProject(c1.user.id, 'Alpha');
    const p2 = await insertProject(c2.user.id, 'Beta');
    await insertProject(c2.user.id, 'Gamma');
    await insertTask(p1, { statut: 'TERMINEE' });
    await insertTask(p1, { statut: 'EN_COURS', dateLimite: dateOffset(-1), priorite: 'HAUTE' });
    await insertTask(p2, { statut: 'NON_COMMENCEE' });
    await insertTask(p2, { statut: 'TERMINEE', dateLimite: dateOffset(-4) });
    const res = await admin.agent.get('/api/dashboard');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      perimetre: 'GLOBAL', totalProjets: 3, totalTaches: 4,
      tachesNonCommencees: 1, tachesEnCours: 1, tachesTerminees: 2, tachesEnRetard: 1,
      projetsParStatut: { NON_COMMENCE: 1, EN_COURS: 2, TERMINE: 0 },
      tachesParPriorite: { FAIBLE: 0, MOYENNE: 3, HAUTE: 1 },
    });
    const alpha = res.body.avancementParProjet.find((p: { nom: string }) => p.nom === 'Alpha');
    expect(alpha).toMatchObject({ avancement: 50, totalTaches: 2, enRetard: 1 });
  });
  it('chef : limité à ses projets', async () => {
    const c1 = await loginAs('CHEF_PROJET');
    const c2 = await loginAs('CHEF_PROJET');
    const p1 = await insertProject(c1.user.id);
    const p2 = await insertProject(c2.user.id);
    await insertTask(p1);
    await insertTask(p2);
    await insertTask(p2);
    const res = await c1.agent.get('/api/dashboard');
    expect(res.body).toMatchObject({ perimetre: 'CHEF', totalProjets: 1, totalTaches: 1 });
  });
  it('base vide : zéros, pas d’erreur', async () => {
    const admin = await loginAs('ADMIN');
    const res = await admin.agent.get('/api/dashboard');
    expect(res.body).toMatchObject({ totalProjets: 0, totalTaches: 0, avancementParProjet: [] });
  });
  it('employé : pas de tableau de bord (A7)', async () => {
    const emp = await loginAs('EMPLOYE');
    expect((await emp.agent.get('/api/dashboard')).status).toBe(403);
  });
});
