import type {
  MyTasksSummaryDTO,
  Paginated,
  TaskCreateInput,
  TaskDTO,
  TaskHistoryAction,
  TaskHistoryChange,
  TaskHistoryEntryDTO,
  TaskListQuery,
  TaskStatus,
  TaskUpdateInput,
} from '@gp/shared';
import {
  addYearsISO,
  DUE_SOON_DAYS,
  MAX_DEADLINE_YEARS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  taskCreateSchema,
  taskUpdateSchema,
  todayISO,
} from '@gp/shared';
import type { z } from 'zod';
import { config } from '../../config.js';
import { pool, withTransaction, type Queryable } from '../../db/pool.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { likePattern, taskScope } from '../../lib/scope.js';
import type { AuthUser } from '../../middleware/auth.js';
import { assertOwnProject } from '../projects/projects.service.js';
import { frDate, notify } from '../notifications/notifications.service.js';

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
  echeance_proche: boolean;
  assignee_id: string | null;
  assignee_prenom: string | null;
  assignee_nom: string | null;
  created_at: Date;
  updated_at: Date;
}

const DUE_SOON_SQL = DUE_SOON_DAYS;

const SELECT = `
  SELECT t.id, t.project_id, p.nom AS project_nom, t.titre, t.description, t.statut, t.priorite,
         t.date_limite, (t.statut <> 'TERMINEE' AND t.date_limite < CURRENT_DATE) AS en_retard,
         (t.statut <> 'TERMINEE' AND t.date_limite >= CURRENT_DATE AND t.date_limite < CURRENT_DATE + ${DUE_SOON_SQL}) AS echeance_proche,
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
  echeanceProche: r.echeance_proche,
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

function buildFilters(actor: AuthUser, query: TaskListQuery) {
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
  const dueSoon = `(t.statut <> 'TERMINEE' AND t.date_limite >= CURRENT_DATE AND t.date_limite < CURRENT_DATE + ${DUE_SOON_SQL})`;
  if (query.dueSoon === true) where.push(dueSoon);
  if (query.dueSoon === false) where.push(`NOT ${dueSoon}`);
  const order = `${SORT_COLUMNS[query.sort]} ${query.order === 'desc' ? 'DESC' : 'ASC'}, t.id`;
  return { params, where: where.join(' AND '), order };
}

export async function listTasks(actor: AuthUser, query: TaskListQuery): Promise<Paginated<TaskDTO>> {
  const { params, where, order } = buildFilters(actor, query);
  params.push(query.pageSize, (query.page - 1) * query.pageSize);
  const { rows } = await pool.query<TaskRow & { total: number }>(
    `${SELECT.replace('SELECT', 'SELECT count(*) OVER ()::int AS total,')}
      WHERE ${where}
      ORDER BY ${order}
      LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );
  let total = rows[0]?.total ?? 0;
  if (rows.length === 0 && query.page > 1) {
    // page au-delà de la fin : il faut quand même le total
    const c = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM tasks t JOIN projects p ON p.id = t.project_id WHERE ${where}`,
      params.slice(0, -2),
    );
    total = c.rows[0]!.n;
  }
  return { items: rows.map(toDTO), total, page: query.page, pageSize: query.pageSize };
}

export const EXPORT_MAX_ROWS = 5000;

export async function exportTasks(actor: AuthUser, query: TaskListQuery): Promise<{ items: TaskDTO[]; truncated: boolean }> {
  const { params, where, order } = buildFilters(actor, query);
  params.push(EXPORT_MAX_ROWS + 1);
  const { rows } = await pool.query<TaskRow>(`${SELECT} WHERE ${where} ORDER BY ${order} LIMIT $${params.length}`, params);
  return { items: rows.slice(0, EXPORT_MAX_ROWS).map(toDTO), truncated: rows.length > EXPORT_MAX_ROWS };
}

async function fetchTask(db: Queryable, actor: AuthUser, id: string): Promise<TaskDTO> {
  const params: unknown[] = [id];
  const { rows } = await db.query<TaskRow>(`${SELECT} WHERE t.id = $1 AND ${taskScope(actor, 't', 'p', params)}`, params);
  if (!rows[0]) throw notFound('Tâche introuvable ou inaccessible.');
  return toDTO(rows[0]);
}

export const getTask = (actor: AuthUser, id: string) => fetchTask(pool, actor, id);

// RG-05 : on n'affecte une tâche qu'à un employé existant.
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

// A9 : pas de date passée, ni trop lointaine (souvent une faute de frappe sur l'année).
function assertDeadline(dateLimite: string) {
  const t = today();
  if (dateLimite < t) {
    throw badRequest('La date limite ne peut pas être dans le passé.', {
      dateLimite: "Choisissez aujourd'hui ou une date future.",
    });
  }
  const max = addYearsISO(t, MAX_DEADLINE_YEARS);
  if (dateLimite > max) {
    throw badRequest(`La date limite est trop lointaine (plus de ${MAX_DEADLINE_YEARS} ans).`, {
      dateLimite: `Vérifiez l'année : la date limite doit être au plus tard le ${max.split('-').reverse().join('/')}.`,
    });
  }
}

async function assertWithinProject(db: Queryable, projectId: string, dateLimite: string) {
  const { rows } = await db.query<{ date_debut: string; date_fin: string }>(
    'SELECT date_debut, date_fin FROM projects WHERE id = $1 FOR SHARE',
    [projectId],
  );
  const p = rows[0];
  if (!p) return;
  if (dateLimite < p.date_debut || dateLimite > p.date_fin) {
    const fr = (iso: string) => iso.split('-').reverse().join('/');
    throw badRequest('La date limite est en dehors de la période du projet.', {
      dateLimite: `Choisissez une date comprise dans la période du projet, du ${fr(p.date_debut)} au ${fr(p.date_fin)} (ou prolongez d’abord le projet).`,
    });
  }
}

const authorLabel = (actor: AuthUser) => `${actor.prenom} ${actor.nom}`.trim() || actor.email;

async function recordHistory(db: Queryable, actor: AuthUser, taskId: string, action: TaskHistoryAction, changes: TaskHistoryChange[]) {
  await db.query(
    `INSERT INTO task_history (task_id, auteur_id, auteur_label, action, changements) VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [taskId, actor.id, authorLabel(actor), action, JSON.stringify(changes)],
  );
}

async function assigneeName(db: Queryable, id: string | null): Promise<string | null> {
  if (!id) return null;
  const { rows } = await db.query<{ n: string }>(`SELECT prenom || ' ' || nom AS n FROM users WHERE id = $1`, [id]);
  return rows[0]?.n ?? null;
}

export async function getTaskHistory(actor: AuthUser, id: string): Promise<TaskHistoryEntryDTO[]> {
  await fetchTask(pool, actor, id); // contrôle du périmètre (404 sinon)
  const { rows } = await pool.query<{ id: string; action: TaskHistoryAction; auteur_label: string; changements: TaskHistoryChange[]; created_at: Date }>(
    `SELECT id, action, auteur_label, changements, created_at FROM task_history WHERE task_id = $1 ORDER BY created_at DESC, id LIMIT 200`,
    [id],
  );
  return rows.map((r) => ({ id: r.id, action: r.action, auteur: r.auteur_label, changements: r.changements, createdAt: r.created_at.toISOString() }));
}

const assignedNotification = (actor: AuthUser, t: TaskDTO) => ({
  userId: t.assignee?.id,
  type: 'TACHE_ASSIGNEE' as const,
  taskId: t.id,
  projectId: t.projectId,
  message: `${authorLabel(actor)} vous a confié la tâche « ${t.titre} » (${t.projectNom}), à rendre le ${frDate(t.dateLimite)}.`,
});

function describeChange(c: TaskHistoryChange): string {
  switch (c.champ) {
    case 'dateLimite':
      return `date limite au ${frDate(c.apres ?? '')}`;
    case 'priorite':
      return `priorité ${TASK_PRIORITY_LABELS[c.apres as keyof typeof TASK_PRIORITY_LABELS]?.toLowerCase() ?? ''}`;
    case 'statut':
      return `statut « ${TASK_STATUS_LABELS[c.apres as TaskStatus] ?? c.apres} »`;
    case 'titre':
      return 'titre modifié';
    case 'description':
      return 'description modifiée';
    default:
      return '';
  }
}

// le chef est prévenu quand la dernière tâche ouverte de son projet est terminée
async function notifyIfProjectFinished(db: Queryable, actor: AuthUser, projectId: string) {
  const { rows } = await db.query<{ nom: string; chef_id: string; statut: string }>(
    'SELECT nom, chef_id, statut FROM project_overview WHERE id = $1',
    [projectId],
  );
  const p = rows[0];
  if (p?.statut !== 'TERMINE') return;
  await notify(db, actor, [
    { userId: p.chef_id, type: 'PROJET_TERMINE', projectId, message: `Le projet « ${p.nom} » est terminé : toutes ses tâches sont terminées.` },
  ]);
}

export async function createTask(actor: AuthUser, input: CreateData): Promise<TaskDTO> {
  assertDeadline(input.dateLimite);
  return withTransaction(async (db) => {
    // le projet ne doit pas être supprimé pendant l'ajout
    await assertOwnProject(actor, input.projectId, db);
    await assertWithinProject(db, input.projectId, input.dateLimite);
    await assertAssignable(db, input.assigneeId);
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO tasks (project_id, titre, description, priorite, statut, date_limite, assignee_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [input.projectId, input.titre, input.description, input.priorite, input.statut, input.dateLimite, input.assigneeId],
    );
    const taskId = rows[0]!.id;
    await recordHistory(db, actor, taskId, 'CREATION', [
      { champ: 'statut', avant: null, apres: input.statut },
      { champ: 'priorite', avant: null, apres: input.priorite },
      { champ: 'dateLimite', avant: null, apres: input.dateLimite },
      { champ: 'assignee', avant: null, apres: await assigneeName(db, input.assigneeId) },
    ]);
    const task = await fetchTask(db, actor, taskId);
    await notify(db, actor, [assignedNotification(actor, task)]);
    return task;
  });
}

interface LockedTask {
  titre: string;
  description: string | null;
  priorite: string;
  statut: TaskStatus;
  date_limite: string;
  assignee_id: string | null;
  chef_id: string;
  project_id: string;
}

async function lockOwnTask(db: Queryable, actor: AuthUser, id: string): Promise<LockedTask> {
  if (actor.role !== 'CHEF_PROJET') throw forbidden();
  const { rows } = await db.query<LockedTask>(
    `SELECT t.titre, t.description, t.priorite, t.statut, t.date_limite, t.assignee_id, t.project_id, p.chef_id
       FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = $1 FOR UPDATE OF t`,
    [id],
  );
  if (!rows[0] || rows[0].chef_id !== actor.id) throw notFound('Tâche introuvable ou inaccessible.');
  return rows[0];
}

export async function updateTask(actor: AuthUser, id: string, input: UpdateData): Promise<TaskDTO> {
  return withTransaction(async (db) => {
    const current = await lockOwnTask(db, actor, id);
    // Une date déjà dépassée peut rester telle quelle, mais toute nouvelle date doit être future (A9).
    if (input.dateLimite !== undefined && input.dateLimite !== current.date_limite) {
      assertDeadline(input.dateLimite);
      await assertWithinProject(db, current.project_id, input.dateLimite);
    }
    await assertAssignable(db, input.assigneeId);
    const changes: TaskHistoryChange[] = [];
    const diff = (champ: TaskHistoryChange['champ'], avant: string | null, apres: string | null | undefined) => {
      if (apres !== undefined && apres !== avant) changes.push({ champ, avant, apres });
    };
    diff('titre', current.titre, input.titre);
    diff('description', current.description, input.description);
    diff('priorite', current.priorite, input.priorite);
    diff('statut', current.statut, input.statut);
    diff('dateLimite', current.date_limite, input.dateLimite);
    if (input.assigneeId !== undefined && input.assigneeId !== current.assignee_id) {
      changes.push({ champ: 'assignee', avant: await assigneeName(db, current.assignee_id), apres: await assigneeName(db, input.assigneeId) });
    }
    // rien n'a changé : pas d'entrée vide dans l'historique
    if (changes.length === 0) return fetchTask(db, actor, id);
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
    await recordHistory(db, actor, id, 'MODIFICATION', changes);
    const task = await fetchTask(db, actor, id);
    const assigneeChanged = changes.some((c) => c.champ === 'assignee');
    const others = changes.filter((c) => c.champ !== 'assignee').map(describeChange).filter(Boolean);
    await notify(db, actor, [
      ...(assigneeChanged
        ? [
            assignedNotification(actor, task),
            {
              userId: current.assignee_id,
              type: 'TACHE_RETIREE' as const,
              taskId: id,
              projectId: task.projectId,
              message: `La tâche « ${task.titre} » (${task.projectNom}) ne vous est plus confiée.`,
            },
          ]
        : others.length > 0
          ? [
              {
                userId: task.assignee?.id,
                type: 'TACHE_MODIFIEE' as const,
                taskId: id,
                projectId: task.projectId,
                message: `${authorLabel(actor)} a modifié votre tâche « ${task.titre} » : ${others.join(', ')}.`,
              },
            ]
          : []),
    ]);
    if (input.statut === 'TERMINEE' && current.statut !== 'TERMINEE') await notifyIfProjectFinished(db, actor, task.projectId);
    return task;
  });
}

export async function updateTaskStatus(actor: AuthUser, id: string, statut: TaskStatus): Promise<TaskDTO> {
  if (actor.role === 'ADMIN') throw forbidden('L’administrateur consulte les tâches mais ne les modifie pas.');
  return withTransaction(async (db) => {
    // verrou + condition d'appartenance dans la même requête
    const condition = actor.role === 'CHEF_PROJET' ? 'project_id IN (SELECT id FROM projects WHERE chef_id = $1)' : 'assignee_id = $1';
    const cur = await db.query<{ statut: TaskStatus }>(`SELECT statut FROM tasks WHERE id = $2 AND ${condition} FOR UPDATE`, [actor.id, id]);
    if (!cur.rows[0]) throw notFound('Tâche introuvable ou inaccessible.');
    if (cur.rows[0].statut === statut) return fetchTask(db, actor, id);
    await db.query('UPDATE tasks SET statut = $1 WHERE id = $2', [statut, id]);
    await recordHistory(db, actor, id, 'STATUT', [{ champ: 'statut', avant: cur.rows[0].statut, apres: statut }]);
    const task = await fetchTask(db, actor, id);
    const chef = await db.query<{ chef_id: string }>('SELECT chef_id FROM projects WHERE id = $1', [task.projectId]);
    await notify(db, actor, [
      {
        // l'employé prévient son chef, le chef prévient l'employé concerné
        userId: actor.role === 'EMPLOYE' ? chef.rows[0]?.chef_id : task.assignee?.id,
        type: 'STATUT_CHANGE',
        taskId: id,
        projectId: task.projectId,
        message: `${authorLabel(actor)} a passé « ${task.titre} » (${task.projectNom}) à « ${TASK_STATUS_LABELS[statut]} ».`,
      },
    ]);
    if (statut === 'TERMINEE') await notifyIfProjectFinished(db, actor, task.projectId);
    return task;
  });
}

export async function deleteTask(actor: AuthUser, id: string): Promise<void> {
  await withTransaction(async (db) => {
    const task = await lockOwnTask(db, actor, id);
    // demandé par le client : une tâche en cours ne se supprime pas (comme un projet non terminé)
    if (task.statut === 'EN_COURS') {
      throw conflict('TASK_IN_PROGRESS', 'Cette tâche est en cours : elle ne peut pas être supprimée. Terminez-la ou remettez-la à « Non commencée » d’abord.');
    }
    await db.query('DELETE FROM tasks WHERE id = $1', [id]);
    const p = await db.query<{ nom: string }>('SELECT nom FROM projects WHERE id = $1', [task.project_id]);
    await notify(db, actor, [
      {
        userId: task.assignee_id,
        type: 'TACHE_SUPPRIMEE',
        projectId: task.project_id,
        message: `${authorLabel(actor)} a supprimé la tâche « ${task.titre} » (${p.rows[0]?.nom ?? 'projet'}) qui vous était confiée.`,
      },
    ]);
  });
}

export async function myTasksSummary(actor: AuthUser): Promise<MyTasksSummaryDTO> {
  const { rows } = await pool.query<MyTasksSummaryDTO>(
    `SELECT count(*) FILTER (WHERE statut = 'NON_COMMENCEE')::int AS "nonCommencees",
            count(*) FILTER (WHERE statut = 'EN_COURS')::int      AS "enCours",
            count(*) FILTER (WHERE statut = 'TERMINEE')::int      AS "terminees",
            count(*) FILTER (WHERE statut <> 'TERMINEE' AND date_limite < CURRENT_DATE)::int AS "enRetard",
            count(*) FILTER (WHERE statut <> 'TERMINEE' AND date_limite >= CURRENT_DATE AND date_limite < CURRENT_DATE + ${DUE_SOON_SQL})::int AS "echeanceProche"
       FROM tasks WHERE assignee_id = $1`,
    [actor.id],
  );
  return rows[0]!;
}

export type { TaskCreateInput, TaskUpdateInput };
