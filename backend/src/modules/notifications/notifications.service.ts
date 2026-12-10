import { addDaysISO, DUE_SOON_DAYS, todayISO, type NotificationDTO, type NotificationListDTO, type NotificationType } from '@gp/shared';
import { config } from '../../config.js';
import { pool, withTransaction, type Queryable } from '../../db/pool.js';
import { notFound } from '../../lib/errors.js';
import type { AuthUser } from '../../middleware/auth.js';

export const PROJECT_END_WARNING_DAYS = 7;
const KEEP_READ_DAYS = 30;
const LIST_LIMIT = 50;

export interface NewNotification {
  userId: string | null | undefined;
  type: NotificationType;
  message: string;
  taskId?: string | null;
  projectId?: string | null;
}

export const frDate = (iso: string) => iso.split('-').reverse().join('/');

function whenLabel(dateLimite: string, today: string) {
  if (dateLimite === today) return "aujourd'hui";
  if (dateLimite === addDaysISO(today, 1)) return 'demain';
  return `le ${frDate(dateLimite)}`;
}

// Notifications liées à une action : écrites dans la même transaction que l'action.
// On ne se notifie jamais soi-même.
export async function notify(db: Queryable, actor: AuthUser, list: NewNotification[]) {
  const rows = list.filter((n): n is NewNotification & { userId: string } => !!n.userId && n.userId !== actor.id);
  if (rows.length === 0) return;
  await db.query(
    `INSERT INTO notifications (user_id, type, message, task_id, project_id)
     SELECT * FROM unnest($1::uuid[], $2::notification_type[], $3::text[], $4::uuid[], $5::uuid[])`,
    [rows.map((r) => r.userId), rows.map((r) => r.type), rows.map((r) => r.message), rows.map((r) => r.taskId ?? null), rows.map((r) => r.projectId ?? null)],
  );
}

// Rappels calculés à partir des dates : créés à la consultation, une seule fois par
// tâche (ou projet) et par date grâce à dedup_key. Les rappels devenus faux sont retirés.
async function syncReminders(db: Queryable, user: AuthUser) {
  const today = todayISO(config.APP_TIMEZONE);
  const reminders: (NewNotification & { key: string })[] = [];

  if (user.role === 'EMPLOYE' || user.role === 'CHEF_PROJET') {
    const scope = user.role === 'EMPLOYE' ? 't.assignee_id = $1' : 'p.chef_id = $1';
    const { rows } = await db.query<{ id: string; titre: string; date_limite: string; project_id: string; project_nom: string }>(
      `SELECT t.id, t.titre, t.date_limite, t.project_id, p.nom AS project_nom
         FROM tasks t JOIN projects p ON p.id = t.project_id
        WHERE ${scope} AND t.statut <> 'TERMINEE' AND t.date_limite < $2::date + $3::int`,
      [user.id, today, DUE_SOON_DAYS],
    );
    for (const t of rows) {
      const late = t.date_limite < today;
      const mine = user.role === 'EMPLOYE';
      reminders.push({
        userId: user.id,
        type: late ? 'TACHE_EN_RETARD' : 'ECHEANCE_PROCHE',
        key: `${late ? 'retard' : 'echeance'}:${t.id}:${t.date_limite}`,
        taskId: t.id,
        projectId: t.project_id,
        message: late
          ? `${mine ? 'Votre tâche' : 'La tâche'} « ${t.titre} » (${t.project_nom}) est en retard : la date limite était le ${frDate(t.date_limite)}.`
          : `${mine ? 'Votre tâche' : 'La tâche'} « ${t.titre} » (${t.project_nom}) arrive à échéance ${whenLabel(t.date_limite, today)}.`,
      });
    }
  }

  if (user.role === 'CHEF_PROJET') {
    const { rows } = await db.query<{ id: string; nom: string; date_fin: string }>(
      `SELECT id, nom, date_fin FROM project_overview
        WHERE chef_id = $1 AND statut <> 'TERMINE' AND date_fin < $2::date + $3::int`,
      [user.id, today, PROJECT_END_WARNING_DAYS],
    );
    for (const p of rows) {
      const late = p.date_fin < today;
      reminders.push({
        userId: user.id,
        type: late ? 'FIN_PROJET_DEPASSEE' : 'FIN_PROJET_PROCHE',
        key: `${late ? 'fin-depassee' : 'fin-proche'}:${p.id}:${p.date_fin}`,
        projectId: p.id,
        message: late
          ? `Le projet « ${p.nom} » devait se terminer le ${frDate(p.date_fin)} et n'est pas terminé. Prolongez-le ou terminez ses tâches.`
          : `Le projet « ${p.nom} » se termine ${whenLabel(p.date_fin, today)} et n'est pas encore terminé.`,
      });
    }
  }

  // rappels non lus qui ne correspondent plus à rien (tâche terminée, date ou personne changée…)
  await db.query(
    `DELETE FROM notifications n
      WHERE n.user_id = $1 AND NOT n.lu AND n.dedup_key IS NOT NULL AND NOT (n.dedup_key = ANY($2::text[]))`,
    [user.id, reminders.map((r) => r.key)],
  );
  if (reminders.length > 0) {
    await db.query(
      `INSERT INTO notifications (user_id, type, message, task_id, project_id, dedup_key)
       SELECT * FROM unnest($1::uuid[], $2::notification_type[], $3::text[], $4::uuid[], $5::uuid[], $6::text[])
       ON CONFLICT (user_id, dedup_key) WHERE dedup_key IS NOT NULL DO NOTHING`,
      [
        reminders.map((r) => r.userId),
        reminders.map((r) => r.type),
        reminders.map((r) => r.message),
        reminders.map((r) => r.taskId ?? null),
        reminders.map((r) => r.projectId ?? null),
        reminders.map((r) => r.key),
      ],
    );
  }
  await db.query(`DELETE FROM notifications WHERE user_id = $1 AND lu AND created_at < now() - make_interval(days => $2)`, [user.id, KEEP_READ_DAYS]);
}

interface NotificationRow {
  id: string;
  type: NotificationType;
  message: string;
  task_id: string | null;
  project_id: string | null;
  lu: boolean;
  created_at: Date;
}

const toDTO = (r: NotificationRow): NotificationDTO => ({
  id: r.id,
  type: r.type,
  message: r.message,
  taskId: r.task_id,
  projectId: r.project_id,
  lu: r.lu,
  createdAt: r.created_at.toISOString(),
});

export async function listNotifications(user: AuthUser): Promise<NotificationListDTO> {
  return withTransaction(async (db) => {
    // deux onglets ouverts ne doivent pas calculer les rappels en même temps
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`notif:${user.id}`]);
    await syncReminders(db, user);
    const { rows } = await db.query<NotificationRow>(
      `SELECT id, type, message, task_id, project_id, lu, created_at FROM notifications
        WHERE user_id = $1 ORDER BY lu, created_at DESC LIMIT $2`,
      [user.id, LIST_LIMIT],
    );
    const unread = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM notifications WHERE user_id = $1 AND NOT lu', [user.id]);
    return { items: rows.map(toDTO), nonLues: unread.rows[0]!.n };
  });
}

export async function markRead(user: AuthUser, id: string) {
  const res = await pool.query('UPDATE notifications SET lu = true WHERE id = $1 AND user_id = $2', [id, user.id]);
  if (res.rowCount === 0) throw notFound('Notification introuvable.');
}

export async function markAllRead(user: AuthUser) {
  await pool.query('UPDATE notifications SET lu = true WHERE user_id = $1 AND NOT lu', [user.id]);
}

export async function notifyAdmins(db: Queryable, actor: AuthUser, n: Omit<NewNotification, 'userId'>) {
  const { rows } = await db.query<{ id: string }>(`SELECT id FROM users WHERE role = 'ADMIN'`);
  await notify(db, actor, rows.map((a) => ({ ...n, userId: a.id })));
}
