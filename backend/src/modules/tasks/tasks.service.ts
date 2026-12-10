/**
 * Tâches : RG-04 (projet obligatoire), RG-05 (affectation à un employé),
 * RG-07 (chef limité à ses projets), RG-08 (employé : statut de ses tâches
 * uniquement), RG-09 (retard), A9 (date limite non passée à la création).
 */
import type { MyTasksSummaryDTO, Paginated, TaskCreateInput, TaskDTO, TaskListQuery, TaskStatus, TaskUpdateInput } from '@gp/shared';
import { taskCreateSchema, taskUpdateSchema, todayISO } from '@gp/shared';
import type { z } from 'zod';
import { config } from '../../config.js';
import { pool, withTransaction, type Queryable } from '../../db/pool.js';
import { AppError, badRequest, forbidden, notFound } from '../../lib/errors.js';
import { likePattern, taskScope } from '../../lib/scope.js';
import type { AuthUser } from '../../middleware/auth.js';
import { assertOwnProject } from '../projects/projects.service.js';

type CreateData = z.output<typeof taskCreateSchema>;
type UpdateData = z.output<typeof taskUpdateSchema>;

interface TaskRow {
  id: string;
  project_id: string;
  project_nom: string;
  titre: string;
  description: string | null;
  statut: TaskStatus;
  priorite: TaskDTO['priorite'];
  date_limite: string;
  en_retard: boolean;
  assignee_id: string | null;
  assignee_prenom: string | null;
  assignee_nom: string | null;
  created_at: Date;
  updated_at: Date;
}

const SELECT = `
  SELECT t.id, t.project_id, p.nom AS project_nom, t.titre, t.description, t.statut, t.priorite,
         t.date_limite, (t.statut <> 'TERMINEE' AND t.date_limite < CURRENT_DATE) AS en_retard,
         t.assignee_id, a.prenom AS assignee_prenom, a.nom AS assignee_nom, t.created_at, t.updated_at
    FROM tasks t
    JOIN projects p ON p.id = t.project_id
    LEFT JOIN users a ON a.id = t.assignee_id`;

const toDTO = (r: TaskRow): TaskDTO => ({
  id: r.id,
  projectId: r.project_id,
  projectNom: r.project_nom,
  titre: r.titre,
  description: r.description,
  statut: r.statut,
  priorite: r.priorite,
  dateLimite: r.date_limite,
  enRetard: r.en_retard,
  assignee: r.assignee_id ? { id: r.assignee_id, prenom: r.assignee_prenom!, nom: r.assignee_nom! } : null,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

const SORT_COLUMNS: Record<TaskListQuery['sort'], string> = {
  dateLimite: 't.date_limite',
  priorite: 't.priorite',
  statut: 't.statut',
  titre: 'lower(t.titre)',
  createdAt: 't.created_at',
};

const today = () => todayISO(config.APP_TIMEZONE);

export async function listTasks(actor: AuthUser, query: TaskListQuery): Promise<Paginated<TaskDTO>> {
  const params: unknown[] = [];
  const where = [taskScope(actor, 't', 'p', params)];
  const add = (sql: (p: string) => string, value: unknown) => {
    params.push(value);
    where.push(sql(`$${params.length}`));
  };
  if (query.q) add((p) => `f_unaccent(lower(t.titre)) ILIKE f_unaccent(lower(${p}))`, likePattern(query.q));
  if (query.projectId) add((p) => `t.project_id = ${p}`, query.projectId);
  if (query.statut) add((p) => `t.statut = ${p}`, query.statut);
  if (query.priorite) add((p) => `t.priorite = ${p}`, query.priorite);
  if (query.assigneeId === 'none') where.push('t.assignee_id IS NULL');
  else if (query.assigneeId) add((p) => `t.assignee_id = ${p}`, query.assigneeId);
  if (query.dateFrom) add((p) => `t.date_limite >= ${p}`, query.dateFrom);
  if (query.dateTo) add((p) => `t.date_limite <= ${p}`, query.dateTo);
  if (query.overdue === true) where.push(`(t.statut <> 'TERMINEE' AND t.date_limite < CURRENT_DATE)`);
  if (query.overdue === false) where.push(`NOT (t.statut <> 'TERMINEE' AND t.date_limite < CURRENT_DATE)`);

  const order = `${SORT_COLUMNS[query.sort]} ${query.order === 'desc' ? 'DESC' : 'ASC'}, t.id`;
  params.push(query.pageSize, (query.page - 1) * query.pageSize);
  const { rows } = await pool.query<TaskRow & { total: number }>(
    `${SELECT.replace('SELECT', 'SELECT count(*) OVER ()::int AS total,')}
      WHERE ${where.join(' AND ')}
      ORDER BY ${order}
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  let total = rows[0]?.total ?? 0;
  if (rows.length === 0 && query.page > 1) {
    // Page au-delà de la fin : on renvoie quand même le total exact.
    const c = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM tasks t JOIN projects p ON p.id = t.project_id WHERE ${where.join(' AND ')}`,
      params.slice(0, -2),
    );
    total = c.rows[0]!.n;
  }
  return { items: rows.map(toDTO), total, page: query.page, pageSize: query.pageSize };
}

async function fetchTask(db: Queryable, actor: AuthUser, id: string): Promise<TaskDTO> {
  const params: unknown[] = [id];
  const { rows } = await db.query<TaskRow>(`${SELECT} WHERE t.id = $1 AND ${taskScope(actor, 't', 'p', params)}`, params);
  if (!rows[0]) throw notFound('Tâche introuvable ou inaccessible.');
  return toDTO(rows[0]);
}

export const getTask = (actor: AuthUser, id: string) => fetchTask(pool, actor, id);

/** RG-05 : vérifie que la personne affectée existe et est un employé (message précis). */
async function assertAssignable(db: Queryable, assigneeId: string | null | undefined) {
  if (!assigneeId) return;
  const { rows } = await db.query<{ role: string }>('SELECT role FROM users WHERE id = $1 FOR SHARE', [assigneeId]);
  if (!rows[0]) {
    throw new AppError(422, 'ASSIGNEE_NOT_FOUND', 'L’employé sélectionné n’existe plus. Rechargez la page et choisissez un autre employé.', {
      assigneeId: 'Cet employé n’existe plus.',
    });
  }
  if (rows[0].role !== 'EMPLOYE') {
    throw new AppError(422, 'INVALID_ASSIGNEE', 'Une tâche ne peut être assignée qu’à un employé.', { assigneeId: 'Choisissez un employé.' });
  }
}

function assertDateNotPast(dateLimite: string) {
  if (dateLimite < today()) {
    throw badRequest('La date limite ne peut pas être dans le passé.', {
      dateLimite: "Choisissez aujourd'hui ou une date future.",
    });
  }
}

export async function createTask(actor: AuthUser, input: CreateData): Promise<TaskDTO> {
  assertDateNotPast(input.dateLimite);
  return withTransaction(async (db) => {
    // Verrou partagé sur le projet : il ne peut pas être supprimé pendant l'ajout.
    await assertOwnProject(actor, input.projectId, db);
    await db.query('SELECT 1 FROM projects WHERE id = $1 FOR SHARE', [input.projectId]);
    await assertAssignable(db, input.assigneeId);
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO tasks (project_id, titre, description, priorite, statut, date_limite, assignee_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [input.projectId, input.titre, input.description, input.priorite, input.statut, input.dateLimite, input.assigneeId],
    );
    return fetchTask(db, actor, rows[0]!.id);
  });
}

/** Charge la tâche avec verrou et vérifie que le chef en est responsable. */
async function lockOwnTask(db: Queryable, actor: AuthUser, id: string) {
  if (actor.role !== 'CHEF_PROJET') throw forbidden();
  const { rows } = await db.query<{ date_limite: string; chef_id: string }>(
    `SELECT t.date_limite, p.chef_id FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = $1 FOR UPDATE OF t`,
    [id],
  );
  if (!rows[0] || rows[0].chef_id !== actor.id) throw notFound('Tâche introuvable ou inaccessible.');
  return rows[0];
}

export async function updateTask(actor: AuthUser, id: string, input: UpdateData): Promise<TaskDTO> {
  return withTransaction(async (db) => {
    const current = await lockOwnTask(db, actor, id);
    // Une date déjà dépassée peut rester telle quelle, mais toute nouvelle date doit être future (A9).
    if (input.dateLimite !== undefined && input.dateLimite !== current.date_limite) assertDateNotPast(input.dateLimite);
    await assertAssignable(db, input.assigneeId);
    const columns: Record<string, unknown> = {
      titre: input.titre,
      description: input.description,
      priorite: input.priorite,
      statut: input.statut,
      date_limite: input.dateLimite,
      assignee_id: input.assigneeId,
    };
    const sets: string[] = [];
    const params: unknown[] = [];
    for (const [col, value] of Object.entries(columns)) {
      if (value === undefined) continue;
      params.push(value);
      sets.push(`${col} = $${params.length}`);
    }
    params.push(id);
    await db.query(`UPDATE tasks SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
    return fetchTask(db, actor, id);
  });
}

export async function updateTaskStatus(actor: AuthUser, id: string, statut: TaskStatus): Promise<TaskDTO> {
  if (actor.role === 'ADMIN') throw forbidden('L’administrateur consulte les tâches mais ne les modifie pas.');
  return withTransaction(async (db) => {
    // La condition d'appartenance est vérifiée dans la même instruction que la mise à jour.
    const condition =
      actor.role === 'CHEF_PROJET'
        ? 'project_id IN (SELECT id FROM projects WHERE chef_id = $3)'
        : 'assignee_id = $3';
    const r = await db.query(`UPDATE tasks SET statut = $1 WHERE id = $2 AND ${condition}`, [statut, id, actor.id]);
    if (r.rowCount === 0) throw notFound('Tâche introuvable ou inaccessible.');
    return fetchTask(db, actor, id);
  });
}

export async function deleteTask(actor: AuthUser, id: string): Promise<void> {
  await withTransaction(async (db) => {
    await lockOwnTask(db, actor, id);
    await db.query('DELETE FROM tasks WHERE id = $1', [id]);
  });
}

export async function myTasksSummary(actor: AuthUser): Promise<MyTasksSummaryDTO> {
  const { rows } = await pool.query<MyTasksSummaryDTO>(
    `SELECT count(*) FILTER (WHERE statut = 'NON_COMMENCEE')::int AS "nonCommencees",
            count(*) FILTER (WHERE statut = 'EN_COURS')::int      AS "enCours",
            count(*) FILTER (WHERE statut = 'TERMINEE')::int      AS "terminees",
            count(*) FILTER (WHERE statut <> 'TERMINEE' AND date_limite < CURRENT_DATE)::int AS "enRetard"
       FROM tasks WHERE assignee_id = $1`,
    [actor.id],
  );
  return rows[0]!;
}

export type { TaskCreateInput, TaskUpdateInput };
