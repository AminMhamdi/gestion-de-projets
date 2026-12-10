import type { ProjectStatus, Role, TaskPriority, TaskStatus } from '@gp/shared';
import { PROJECT_STATUS_LABELS, ROLE_LABELS, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from '@gp/shared';

const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** AAAA-MM-JJ → « 12 déc. 2026 » (sans décalage de fuseau). */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  return dateFmt.format(new Date(Date.UTC(y, m - 1, d)));
}

/** Date du jour locale au format AAAA-MM-JJ (attribut min des champs date). */
export function todayLocal(): string {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
}

export const fullName = (u: { prenom: string; nom: string }) => `${u.prenom} ${u.nom}`;
export const initials = (u: { prenom: string; nom: string }) => `${u.prenom[0] ?? ''}${u.nom[0] ?? ''}`.toUpperCase();
export const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

export const taskStatusTone: Record<TaskStatus, Tone> = { NON_COMMENCEE: 'neutral', EN_COURS: 'info', TERMINEE: 'success' };
export const projectStatusTone: Record<ProjectStatus, Tone> = { NON_COMMENCE: 'neutral', EN_COURS: 'info', TERMINE: 'success' };
export const priorityTone: Record<TaskPriority, Tone> = { FAIBLE: 'neutral', MOYENNE: 'warning', HAUTE: 'danger' };

export { PROJECT_STATUS_LABELS, ROLE_LABELS, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS };
export type { Role };
