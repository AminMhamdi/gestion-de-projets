import { beforeEach, describe, expect, it } from 'vitest';
import { createUser, dateOffset, insertProject, insertTask, loginAs, pool, projectDates, resetDb } from './helpers.js';

beforeEach(resetDb);

type Agent = Awaited<ReturnType<typeof loginAs>>['agent'];
const list = async (agent: Agent) => (await agent.get('/api/notifications')).body as { items: { id: string; type: string; message: string; lu: boolean }[]; nonLues: number };

describe('événements', () => {
  it('l’administrateur est prévenu de la création et de la suppression d’un projet', async () => {
    const admin = await loginAs('ADMIN');
    const chef = await loginAs('CHEF_PROJET', { prenom: 'Leïla', nom: 'Ben Salah' });
    const p = await chef.agent.post('/api/projects').send({ nom: 'Projet notifié', ...projectDates() });
    let n = await list(admin.agent);
    expect(n.nonLues).toBe(1);
    expect(n.items[0]).toMatchObject({ type: 'PROJET_CREE', lu: false });
    expect(n.items[0]!.message).toMatch(/Leïla Ben Salah a créé le projet « Projet notifié »/);
    await chef.agent.delete(`/api/projects/${p.body.project.id}`);
    n = await list(admin.agent);
    expect(n.items.map((i) => i.type)).toContain('PROJET_SUPPRIME');
    // le chef ne se notifie pas lui-même
    expect((await list(chef.agent)).nonLues).toBe(0);
  });

  it('l’employé est prévenu quand une tâche lui est confiée, retirée, modifiée ou supprimée', async () => {
    const chef = await loginAs('CHEF_PROJET');
    const emp = await loginAs('EMPLOYE');
    const other = await createUser('EMPLOYE');
    const project = await insertProject(chef.user.id, 'Site web');
    const t = await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'Maquette', dateLimite: dateOffset(20), assigneeId: emp.user.id });
    let n = await list(emp.agent);
    expect(n.items[0]).toMatchObject({ type: 'TACHE_ASSIGNEE' });
    expect(n.items[0]!.message).toMatch(/« Maquette » \(Site web\)/);
    await chef.agent.patch(`/api/tasks/${t.body.task.id}`).send({ priorite: 'HAUTE', dateLimite: dateOffset(25) });
    n = await list(emp.agent);
    expect(n.items.find((i) => i.type === 'TACHE_MODIFIEE')!.message).toMatch(/priorité haute/);
    await chef.agent.patch(`/api/tasks/${t.body.task.id}`).send({ assigneeId: other.id });
    n = await list(emp.agent);
    expect(n.items.map((i) => i.type)).toContain('TACHE_RETIREE');
    const t2 = await chef.agent.post('/api/tasks').send({ projectId: project, titre: 'Contenu', dateLimite: dateOffset(20), assigneeId: emp.user.id });
    await chef.agent.delete(`/api/tasks/${t2.body.task.id}`);
    n = await list(emp.agent);
    expect(n.items.map((i) => i.type)).toContain('TACHE_SUPPRIMEE');
  });

  it('le chef est prévenu des changements de statut et de la fin du projet', async () => {
    const chef = await loginAs('CHEF_PROJET');
    const emp = await loginAs('EMPLOYE', { prenom: 'Sami', nom: 'Trabelsi' });
    const project = await insertProject(chef.user.id, 'ERP');
    const t = await insertTask(project, { assigneeId: emp.user.id, dateLimite: dateOffset(20) });
    await emp.agent.patch(`/api/tasks/${t}/status`).send({ statut: 'TERMINEE' });
    const n = await list(chef.agent);
    expect(n.items.find((i) => i.type === 'STATUT_CHANGE')!.message).toMatch(/Sami Trabelsi a passé .* à « Terminée »/);
    expect(n.items.find((i) => i.type === 'PROJET_TERMINE')!.message).toMatch(/« ERP » est terminé/);
  });

  it('le chef est prévenu quand un employé supprimé laisse des tâches sans responsable', async () => {
    const admin = await loginAs('ADMIN');
    const chef = await loginAs('CHEF_PROJET');
    const emp = await createUser('EMPLOYE');
    const project = await insertProject(chef.user.id);
    await insertTask(project, { assigneeId: emp.id });
    await insertTask(project, { assigneeId: emp.id, statut: 'TERMINEE' });
    expect((await admin.agent.delete(`/api/users/${emp.id}`)).status).toBe(200);
    const n = await list(chef.agent);
    expect(n.items.filter((i) => i.type === 'TACHE_SANS_RESPONSABLE')).toHaveLength(1);
  });
});

describe('rappels', () => {
  it('échéance proche et retard : une seule fois, et retirés quand la tâche est terminée', async () => {
    const chef = await loginAs('CHEF_PROJET');
    const emp = await loginAs('EMPLOYE');
    const project = await insertProject(chef.user.id);
    const soon = await insertTask(project, { assigneeId: emp.user.id, dateLimite: dateOffset(1), statut: 'EN_COURS' });
    await insertTask(project, { assigneeId: emp.user.id, dateLimite: dateOffset(-2) });
    await insertTask(project, { assigneeId: emp.user.id, dateLimite: dateOffset(30) });
    let n = await list(emp.agent);
    expect(n.items.map((i) => i.type).sort()).toEqual(['ECHEANCE_PROCHE', 'TACHE_EN_RETARD']);
    expect(n.items.find((i) => i.type === 'ECHEANCE_PROCHE')!.message).toMatch(/demain/);
    n = await list(emp.agent);
    expect(n.nonLues).toBe(2);
    await emp.agent.patch(`/api/tasks/${soon}/status`).send({ statut: 'TERMINEE' });
    n = await list(emp.agent);
    expect(n.items.map((i) => i.type)).toEqual(['TACHE_EN_RETARD']);
  });

  it('un rappel lu ne revient pas, mais une nouvelle date limite en crée un nouveau', async () => {
    const chef = await loginAs('CHEF_PROJET');
    const emp = await loginAs('EMPLOYE');
    const project = await insertProject(chef.user.id);
    const t = await insertTask(project, { assigneeId: emp.user.id, dateLimite: dateOffset(0) });
    expect((await list(emp.agent)).nonLues).toBe(1);
    await emp.agent.post('/api/notifications/tout-lu');
    expect((await list(emp.agent)).nonLues).toBe(0);
    await pool.query('UPDATE tasks SET date_limite = $1 WHERE id = $2', [dateOffset(1), t]);
    expect((await list(emp.agent)).nonLues).toBe(1);
  });

  it('le chef est prévenu de la fin proche ou dépassée de ses projets', async () => {
    const chef = await loginAs('CHEF_PROJET');
    const p = await insertProject(chef.user.id, 'Bientôt fini');
    await pool.query('UPDATE projects SET date_fin = $1 WHERE id = $2', [dateOffset(3), p]);
    await insertTask(p, { dateLimite: dateOffset(2) });
    const n = await list(chef.agent);
    expect(n.items.map((i) => i.type)).toContain('FIN_PROJET_PROCHE');
  });

  it('deux consultations simultanées ne créent pas de doublon', async () => {
    const chef = await loginAs('CHEF_PROJET');
    const emp = await loginAs('EMPLOYE');
    const project = await insertProject(chef.user.id);
    await insertTask(project, { assigneeId: emp.user.id, dateLimite: dateOffset(-1) });
    await Promise.all([list(emp.agent), list(emp.agent), list(emp.agent)]);
    const { rows } = await pool.query('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1', [emp.user.id]);
    expect(rows[0].n).toBe(1);
  });
});

describe('lecture et confidentialité', () => {
  it('marquer une notification comme lue, uniquement la sienne', async () => {
    const admin = await loginAs('ADMIN');
    const chef = await loginAs('CHEF_PROJET');
    await chef.agent.post('/api/projects').send({ nom: 'Projet lu', ...projectDates() });
    const n = await list(admin.agent);
    const id = n.items[0]!.id;
    expect((await chef.agent.post(`/api/notifications/${id}/lu`)).status).toBe(404);
    expect((await admin.agent.post(`/api/notifications/${id}/lu`)).status).toBe(204);
    expect((await list(admin.agent)).nonLues).toBe(0);
    expect((await admin.agent.post('/api/notifications/pas-un-id/lu')).status).toBe(400);
  });
  it('sans session : 401', async () => {
    const { default: request } = await import('supertest');
    const { app } = await import('./helpers.js');
    expect((await request(app).get('/api/notifications')).status).toBe(401);
  });
});
