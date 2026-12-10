import type { ProjectStatus, Role, TaskPriority, TaskStatus } from './enums.js';

export interface UserDTO {
  id: string;
  prenom: string;
  nom: string;
  email: string;
  role: Role;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDTO {
  id: string;
  nom: string;
  description: string | null;
  chef: { id: string; prenom: string; nom: string };
  dateDebut: string;
  dateFin: string;
  finDepassee: boolean;
  statut: ProjectStatus;
  avancement: number;
  totalTaches: number;
  tachesNonCommencees: number;
  tachesEnCours: number;
  tachesTerminees: number;
  tachesEnRetard: number;
  createdAt: string;
  updatedAt: string;
}

export interface TaskDTO {
  id: string;
  projectId: string;
  projectNom: string;
  titre: string;
  description: string | null;
  statut: TaskStatus;
  priorite: TaskPriority;
  dateLimite: string;
  enRetard: boolean;
  echeanceProche: boolean;
  assignee: { id: string; prenom: string; nom: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface DashboardDTO {
  perimetre: 'GLOBAL' | 'CHEF';
  totalProjets: number;
  projetsParStatut: Record<ProjectStatus, number>;
  totalTaches: number;
  tachesNonCommencees: number;
  tachesEnCours: number;
  tachesTerminees: number;
  tachesEnRetard: number;
  tachesEcheanceProche: number;
  chargeParEmploye: { id: string; prenom: string; nom: string; nonCommencees: number; enCours: number; terminees: number; enRetard: number }[];
  tachesParPriorite: Record<TaskPriority, number>;
  avancementParProjet: { id: string; nom: string; avancement: number; totalTaches: number; enRetard: number }[];
}

export interface MyTasksSummaryDTO {
  nonCommencees: number;
  enCours: number;
  terminees: number;
  enRetard: number;
  echeanceProche: number;
}

export type TaskHistoryAction = 'CREATION' | 'MODIFICATION' | 'STATUT';

export interface TaskHistoryChange {
  champ: 'titre' | 'description' | 'priorite' | 'statut' | 'dateLimite' | 'assignee';
  avant: string | null;
  apres: string | null;
}

export interface TaskHistoryEntryDTO {
  id: string;
  action: TaskHistoryAction;
  auteur: string;
  changements: TaskHistoryChange[];
  createdAt: string;
}

export interface UserDeletionCheckDTO {
  allowed: boolean;
  reason: string | null;
  tachesEnCours: { id: string; titre: string; projectNom: string }[];
  tachesADesaffecter: number;
  projetsDiriges: number;
}

export interface ApiErrorBody {
  error: { code: string; message: string; fields?: Record<string, string> };
}

export interface EmployeeOptionDTO {
  id: string;
  prenom: string;
  nom: string;
}

export const NOTIFICATION_TYPES = [
  'TACHE_ASSIGNEE',
  'TACHE_RETIREE',
  'TACHE_MODIFIEE',
  'TACHE_SUPPRIMEE',
  'STATUT_CHANGE',
  'PROJET_TERMINE',
  'ECHEANCE_PROCHE',
  'TACHE_EN_RETARD',
  'FIN_PROJET_PROCHE',
  'FIN_PROJET_DEPASSEE',
  'PROJET_CREE',
  'PROJET_SUPPRIME',
  'TACHE_SANS_RESPONSABLE',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  message: string;
  taskId: string | null;
  projectId: string | null;
  lu: boolean;
  createdAt: string;
}

export interface NotificationListDTO {
  items: NotificationDTO[];
  nonLues: number;
}
