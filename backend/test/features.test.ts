/** Échéances proches, bornes de date, historique, export CSV, charge par employé. */
import { beforeEach, describe, expect, it } from 'vitest';
import { addYearsISO } from '@gp/shared';
import { createUser, dateOffset, insertProject, insertTask, loginAs, pool, resetDb } from './helpers.js';

beforeEach(resetDb);

async function setup() {
  const chef = await loginAs('CHEF_PROJET');
  const emp = await loginAs('EMPLOYE', { prenom: 'Sami', nom: 'Trabelsi' });
  const project = await insertProject(chef.user.id, 'Projet A');
  return { chef, emp, project };
}

describe('échéances proches', () => {
  it('drapeau et filtre : aujourd’hui à J+2, non terminée', async () => {
    const { chef, project } = await setup();
    const today = await insertTask(project, { titre: 'Aujourdhui', dateLimite: dateOffset(0) });
    const j2 = await insertTask(project, { titre: 'Dans deux jours', dateLimite: dateOffset(2) });
    await insertTask(project, { titre: 'Dans trois jours', dateLimite: dateOffset(3) });
    await insertTask(project, { titre: 'Hier', dateLimite: dateOffset(-1) });
    await insertTask(project, { titre: 'Finie demain', dateLimite: dateOffset(1), statut: 'TERMINEE' });
    const res = await chef.agent.get('/api/tasks?dueSoon=true');
    expect(res.status).toBe(200);
    expect(res.body.items.map((t: { id: string }) => t.id).sort()).toEqual([today, j2].sort());
    expect(res.body.items.every((t: { echeanceProche: boolean; enRetard: boolean }) => t.echeanceProche && !t.enRetard)).toBe(true);
  });
  it('« en retard » et « échéance proche » ensemble : refus clair', async () => {
    const { chef } = await setup();
    const res = await chef.agent.get('/api/tasks?dueSoon=true&overdue=true');
    expect(res.status).toBe(400);
    expect(res.body.error.fields.dueSoon).toMatch(/un seul/);
  });
  it('plage de dates inversée : refus clair', async () => {
    const { chef } = await setup();
    const res = await chef.agent.get(`/api/tasks?dateFrom=${dateOffset(5)}&dateTo=${dateOffset(1)}`);
    expect(res.status).toBe(400);
    expect(res.body.error.fields.dateTo).toBeDefined();
  });
  it('date impossible ou année absurde refusée', async () => {
    const { chef } = await setup();
    expect((await chef.agent.get('/api/tasks?dateFrom=2026-02-30')).status).toBe(400);
    expect((await chef.agent.get('/api/tasks?dateFrom=0001-01-01')).status).toBe(400);
  });
  it('compté dans le résumé employé et le tableau de bord', async () => {
    const { chef, emp, project } = await setup();
    await insertTask(project, { assigneeId: emp.user.id, dateLimite: dateOffset(1) });
    expect((await emp.agent.get('/api/tasks/summary/mine')).body.echeanceProche).toBe(1);
    expect((await chef.agent.get('/api/dashboard')).body.tachesEcheanceProche).toBe(1);
  });
});

describe('date limite trop lointaine', () => {
  it('création refusée au-delà de 5 ans, acceptée à la limite', async () => {
    const { chef, project } = await setup();
    const max = addYearsISO(dateOffset(0), 5);
    const tooFar = await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'Trop loin', dateLimite: addYearsISO(dateOffset(1), 5) });
    expect(tooFar.status).toBe(400);
    expect(tooFar.body.error.fields.dateLimite).toMatch(/Vérifiez l'année/);
    const ok = await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'À la limite', dateLimite: max });
    expect(ok.status).toBe(201);
  });
  it('modification refusée aussi', async () => {
    const { chef, project } = await setup();
    const t = await insertTask(project);
    const res = await chef.agent.patch(`/api/tasks/${t}`).send({ dateLimite: '2099-01-01' });
    expect(res.status).toBe(400);
  });
});

describe('historique des tâches', () => {
  it('création, modification, statut ; rien si aucune valeur ne change', async () => {
    const { chef, emp, project } = await setup();
    const created = await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'Suivie', dateLimite: dateOffset(4) });
    const id = created.body.task.id as string;
    await chef.agent.patch(`/api/tasks/${id}`).send({ priorite: 'HAUTE', assigneeId: emp.user.id });
    await chef.agent.patch(`/api/tasks/${id}`).send({ priorite: 'HAUTE' }); // aucune différence
    await emp.agent.patch(`/api/tasks/${id}/status`).send({ statut: 'EN_COURS' });
    await emp.agent.patch(`/api/tasks/${id}/status`).send({ statut: 'EN_COURS' }); // aucune différence
    const res = await chef.agent.get(`/api/tasks/${id}/history`);
    expect(res.status).toBe(200);
    const h = res.body.history as { action: string; auteur: string; changements: { champ: string; avant: string | null; apres: string | null }[] }[];
    expect(h.map((e) => e.action)).toEqual(['STATUT', 'MODIFICATION', 'CREATION']);
    expect(h[0]!.auteur).toBe('Sami Trabelsi');
    expect(h[0]!.changements).toEqual([{ champ: 'statut', avant: 'NON_COMMENCEE', apres: 'EN_COURS' }]);
    expect(h[1]!.changements).toEqual(
      expect.arrayContaining([
        { champ: 'priorite', avant: 'MOYENNE', apres: 'HAUTE' },
        { champ: 'assignee', avant: null, apres: 'Sami Trabelsi' },
      ]),
    );
  });
  it('périmètre : un autre chef ou un autre employé reçoit 404', async () => {
    const { chef, emp, project } = await setup();
    const t = await insertTask(project, { assigneeId: emp.user.id });
    const other = await loginAs('CHEF_PROJET');
    const otherEmp = await loginAs('EMPLOYE');
    const admin = await loginAs('ADMIN');
    expect((await other.agent.get(`/api/tasks/${t}/history`)).status).toBe(404);
    expect((await otherEmp.agent.get(`/api/tasks/${t}/history`)).status).toBe(404);
    expect((await emp.agent.get(`/api/tasks/${t}/history`)).status).toBe(200);
    expect((await admin.agent.get(`/api/tasks/${t}/history`)).status).toBe(200);
    expect((await chef.agent.get(`/api/tasks/${t}/history`)).status).toBe(200);
  });
  it('suppression d’un employé : la désaffectation est tracée', async () => {
    const { chef, project } = await setup();
    const admin = await loginAs('ADMIN');
    const victim = await createUser('EMPLOYE', { prenom: 'Nour', nom: 'Haddad' });
    const t = await insertTask(project, { assigneeId: victim.id });
    expect((await admin.agent.delete(`/api/users/${victim.id}`)).status).toBe(200);
    const h = (await chef.agent.get(`/api/tasks/${t}/history`)).body.history;
    expect(h[0].changements[0]).toEqual({ champ: 'assignee', avant: 'Nour Haddad (compte supprimé)', apres: null });
  });
  it('la suppression d’une tâche efface son historique', async () => {
    const { chef, project } = await setup();
    const created = await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'Éphémère', dateLimite: dateOffset(2) });
    await chef.agent.delete(`/api/tasks/${created.body.task.id}`);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM task_history');
    expect(rows[0].n).toBe(0);
  });
});

describe('export CSV', () => {
  it('respecte filtres et périmètre, neutralise les formules', async () => {
    const { chef, emp, project } = await setup();
    await insertTask(project, { titre: '=HYPERLINK("http://x")', assigneeId: emp.user.id, statut: 'EN_COURS' });
    await insertTask(project, { titre: 'Autre statut' });
    const otherChef = await createUser('CHEF_PROJET');
    const foreign = await insertProject(otherChef.id, 'Projet B');
    await insertTask(foreign, { titre: 'Secret', statut: 'EN_COURS' });
    const res = await chef.agent.get('/api/tasks/export.csv?statut=EN_COURS');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="taches-/);
    const text = res.text;
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.trim().split('\r\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('Projet;Tâche;Statut');
    expect(lines[1]).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(text).not.toContain('Secret');
    expect(text).not.toContain('Autre statut');
  });
  it('non connecté → 401 ; filtres invalides → 400', async () => {
    const { chef } = await setup();
    const { default: request } = await import('supertest');
    const { app } = await import('./helpers.js');
    expect((await request(app).get('/api/tasks/export.csv')).status).toBe(401);
    expect((await chef.agent.get('/api/tasks/export.csv?statut=NIMPORTE')).status).toBe(400);
  });
});

describe('charge par employé', () => {
  it('chef : seulement les tâches de ses projets ; tous les employés listés', async () => {
    const { chef, emp, project } = await setup();
    const idle = await createUser('EMPLOYE');
    await insertTask(project, { assigneeId: emp.user.id, statut: 'EN_COURS' });
    await insertTask(project, { assigneeId: emp.user.id, statut: 'NON_COMMENCEE', dateLimite: dateOffset(-2) });
    const otherChef = await createUser('CHEF_PROJET');
    const foreign = await insertProject(otherChef.id, 'Projet B');
    await insertTask(foreign, { assigneeId: emp.user.id, statut: 'EN_COURS' });
    const d = (await chef.agent.get('/api/dashboard')).body;
    const mine = d.chargeParEmploye.find((e: { id: string }) => e.id === emp.user.id);
    expect(mine).toMatchObject({ enCours: 1, nonCommencees: 1, terminees: 0, enRetard: 1 });
    expect(d.chargeParEmploye.find((e: { id: string }) => e.id === idle.id)).toMatchObject({ enCours: 0, nonCommencees: 0 });
    const admin = await loginAs('ADMIN');
    const all = (await admin.agent.get('/api/dashboard')).body.chargeParEmploye.find((e: { id: string }) => e.id === emp.user.id);
    expect(all.enCours).toBe(2);
  });
});
