/**
 * Énumérations métier définies par le cahier des charges (§4 et §5).
 * Les valeurs techniques sont identiques aux types ENUM PostgreSQL.
 */

export const ROLES = ['ADMIN', 'CHEF_PROJET', 'EMPLOYE'] as const;
export type Role = (typeof ROLES)[number];

export const TASK_STATUSES = ['NON_COMMENCEE', 'EN_COURS', 'TERMINEE'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_PRIORITIES = ['FAIBLE', 'MOYENNE', 'HAUTE'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const PROJECT_STATUSES = ['NON_COMMENCE', 'EN_COURS', 'TERMINE'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Administrateur',
  CHEF_PROJET: 'Chef de projet',
  EMPLOYE: 'Employé',
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  NON_COMMENCEE: 'Non commencée',
  EN_COURS: 'En cours',
  TERMINEE: 'Terminée',
};

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  FAIBLE: 'Faible',
  MOYENNE: 'Moyenne',
  HAUTE: 'Haute',
};

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  NON_COMMENCE: 'Non commencé',
  EN_COURS: 'En cours',
  TERMINE: 'Terminé',
};
