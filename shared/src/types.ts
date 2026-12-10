/** Formes des réponses de l'API (DTO). Aucune donnée sensible n'y figure. */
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
  tachesParPriorite: Record<TaskPriority, number>;
  avancementParProjet: { id: string; nom: string; avancement: number; totalTaches: number; enRetard: number }[];
}

export interface MyTasksSummaryDTO {
  nonCommencees: number;
  enCours: number;
  terminees: number;
  enRetard: number;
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

/** Employé tel que proposé dans les listes d'affectation et de filtre. */
export interface EmployeeOptionDTO {
  id: string;
  prenom: string;
  nom: string;
}
