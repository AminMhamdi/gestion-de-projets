import request from 'supertest';
import type { Role } from '@gp/shared';
import { createApp } from '../src/app.js';
import { pool } from '../src/db/pool.js';
import { hashPassword } from '../src/lib/password.js';

export const app = createApp();
export const PASSWORD = 'MotDePasse123';
let hash: string | null = null;

export async function resetDb() {
  await pool.query('TRUNCATE tasks, projects, users RESTART IDENTITY CASCADE');
}

let counter = 0;
export async function createUser(role: Role, overrides: { email?: string; prenom?: string; nom?: string } = {}) {
  hash ??= await hashPassword(PASSWORD);
  counter += 1;
  const email = overrides.email ?? `${role.toLowerCase()}${counter}@test.tn`;
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO users (prenom, nom, email, password_hash, role) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [overrides.prenom ?? 'Prénom', overrides.nom ?? `Nom${counter}`, email, hash, role],
  );
  return { id: rows[0]!.id, email };
}

// Agent supertest connecté (cookie conservé).
export async function loginAs(role: Role, overrides?: Parameters<typeof createUser>[1]) {
  const user = await createUser(role, overrides);
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/login').send({ email: user.email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, user };
}

// Période valide pour créer un projet par l'API.
export const projectDates = () => ({ dateDebut: dateOffset(0), dateFin: dateOffset(90) });

export function dateOffset(days: number): string {
  const tz = process.env.APP_TIMEZONE ?? 'Africa/Tunis';
  const now = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

// Insère une tâche directement (y compris avec une date passée, pour les tests de retard).
export async function insertTask(projectId: string, data: { titre?: string; statut?: string; priorite?: string; dateLimite?: string; assigneeId?: string | null } = {}) {
  counter += 1;
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO tasks (project_id, titre, statut, priorite, date_limite, assignee_id) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
    [projectId, data.titre ?? `Tâche ${counter}`, data.statut ?? 'NON_COMMENCEE', data.priorite ?? 'MOYENNE', data.dateLimite ?? dateOffset(7), data.assigneeId ?? null],
  );
  return rows[0]!.id;
}

export async function insertProject(chefId: string, nom?: string) {
  counter += 1;
  const { rows } = await pool.query<{ id: string }>(
    // Période large par défaut : les tests de tâches ne dépendent pas des dates du projet.
    `INSERT INTO projects (nom, chef_id, date_debut, date_fin)
     VALUES ($1, $2, CURRENT_DATE - interval '5 years', CURRENT_DATE + interval '5 years') RETURNING id`,
    [nom ?? `Projet ${counter}`, chefId],
  );
  return rows[0]!.id;
}

export { pool, request };
