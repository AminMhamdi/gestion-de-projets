/** Accès aux données via TanStack Query : cache, rechargement et invalidation cohérents. */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  DashboardDTO,
  EmployeeOptionDTO,
  MyTasksSummaryDTO,
  Paginated,
  ProjectDTO,
  TaskDTO,
  TaskHistoryEntryDTO,
  TaskStatus,
  UserDeletionCheckDTO,
  UserDTO,
} from '@gp/shared';
import { api } from './client';
import { useDebounced } from '../lib/useDebounced';

export const qk = {
  me: ['me'] as const,
  users: (q?: string) => ['users', q ?? ''] as const,
  employees: ['employees'] as const,
  projects: (q?: string) => ['projects', q ?? ''] as const,
  project: (id: string) => ['project', id] as const,
  tasks: (params: Record<string, unknown>) => ['tasks', params] as const,
  myTasksSummary: ['tasks-summary'] as const,
  dashboard: ['dashboard'] as const,
};

/* -------------------------------------------------------------- Projets */
export const useProjects = (q?: string) =>
  useQuery<ProjectDTO[]>({
    queryKey: qk.projects(q),
    queryFn: ({ signal }) => api<{ items: ProjectDTO[] }>('GET', '/projects', { query: { q }, signal }).then((r) => r.items),
    placeholderData: keepPreviousData,
  });

export const useProject = (id: string) =>
  useQuery({
    queryKey: qk.project(id),
    queryFn: ({ signal }) => api<{ project: ProjectDTO }>('GET', `/projects/${id}`, { signal }).then((r) => r.project),
    retry: false,
  });

/* --------------------------------------------------------------- Tâches */
export type TaskQuery = Partial<
  Record<'q' | 'projectId' | 'statut' | 'priorite' | 'assigneeId' | 'dateFrom' | 'dateTo' | 'overdue' | 'dueSoon' | 'sort' | 'order', string>
> & {
  page?: number;
  pageSize?: number;
};

export const useTasks = (params: TaskQuery, enabled = true) =>
  useQuery<Paginated<TaskDTO>>({
    queryKey: qk.tasks(params),
    queryFn: ({ signal }) => api<Paginated<TaskDTO>>('GET', '/tasks', { query: params, signal }),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useTaskHistory = (id: string) =>
  useQuery({
    queryKey: ['task-history', id],
    queryFn: ({ signal }) => api<{ history: TaskHistoryEntryDTO[] }>('GET', `/tasks/${id}/history`, { signal }).then((r) => r.history),
  });

/** Adresse de l'export CSV avec les filtres courants (le cookie de session suffit). */
export function tasksExportUrl(params: TaskQuery): string {
  const url = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (k === 'page' || k === 'pageSize') continue;
    if (v !== undefined && v !== null && v !== '') url.set(k, String(v));
  }
  const qs = url.toString();
  return `/api/tasks/export.csv${qs ? `?${qs}` : ''}`;
}

export const useMyTasksSummary = (enabled = true) =>
  useQuery({ queryKey: qk.myTasksSummary, queryFn: () => api<MyTasksSummaryDTO>('GET', '/tasks/summary/mine'), enabled });

/* ----------------------------------------------------------- Utilisateurs */
export const useUsers = (q?: string) =>
  useQuery<UserDTO[]>({
    queryKey: qk.users(q),
    queryFn: ({ signal }) => api<{ items: UserDTO[] }>('GET', '/users', { query: { q }, signal }).then((r) => r.items),
    placeholderData: keepPreviousData,
  });

export const useEmployees = (enabled = true) =>
  useQuery({
    queryKey: qk.employees,
    queryFn: () => api<{ items: EmployeeOptionDTO[] }>('GET', '/users/employees').then((r) => r.items),
    enabled,
    staleTime: 60_000,
  });

export const fetchDeletionCheck = (id: string) => api<UserDeletionCheckDTO>('GET', `/users/${id}/deletion-check`);

/* ------------------------------------------------------------ Tableau de bord */
export const useDashboard = (enabled = true) =>
  useQuery({ queryKey: qk.dashboard, queryFn: () => api<DashboardDTO>('GET', '/dashboard'), enabled });

/* -------------------------------------------------------------- Mutations */
/** Toute écriture invalide les vues dérivées (statut projet, compteurs, graphiques). */
function useInvalidateAll() {
  const qc = useQueryClient();
  return () =>
    Promise.all(
      ['projects', 'project', 'tasks', 'tasks-summary', 'task-history', 'dashboard', 'users', 'employees', 'availability'].map((k) =>
        qc.invalidateQueries({ queryKey: [k] }),
      ),
    );
}

export function useMutate<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const invalidate = useInvalidateAll();
  return useMutation({ mutationFn: fn, onSuccess: () => invalidate() });
}

export const projectApi = {
  create: (body: unknown) => api<{ project: ProjectDTO }>('POST', '/projects', { body }).then((r) => r.project),
  update: ({ id, body }: { id: string; body: unknown }) =>
    api<{ project: ProjectDTO }>('PATCH', `/projects/${id}`, { body }).then((r) => r.project),
  remove: (id: string) => api<void>('DELETE', `/projects/${id}`),
};

export const taskApi = {
  create: (body: unknown) => api<{ task: TaskDTO }>('POST', '/tasks', { body }).then((r) => r.task),
  update: ({ id, body }: { id: string; body: unknown }) => api<{ task: TaskDTO }>('PATCH', `/tasks/${id}`, { body }).then((r) => r.task),
  setStatus: ({ id, statut }: { id: string; statut: TaskStatus }) =>
    api<{ task: TaskDTO }>('PATCH', `/tasks/${id}/status`, { body: { statut } }).then((r) => r.task),
  remove: (id: string) => api<void>('DELETE', `/tasks/${id}`),
};

export const userApi = {
  create: (body: unknown) => api<{ user: UserDTO }>('POST', '/users', { body }).then((r) => r.user),
  update: ({ id, body }: { id: string; body: unknown }) => api<{ user: UserDTO }>('PATCH', `/users/${id}`, { body }).then((r) => r.user),
  remove: (id: string) => api<{ tachesDesaffectees: number }>('DELETE', `/users/${id}`),
};

/* -------------------------------------------------------- Disponibilité */
/**
 * Vérifie pendant la saisie qu'un nom n'est pas déjà pris (projet, titre de
 * tâche, e-mail). Purement indicatif : le serveur revérifie à l'envoi.
 * Retourne `taken` uniquement quand la réponse est sûre ; en cas d'erreur
 * réseau on ne bloque rien (le serveur tranchera).
 */
export function useAvailability(
  path: '/projects/name-available' | '/tasks/title-available' | '/users/email-available',
  query: Record<string, string | undefined>,
  enabled: boolean,
): 'idle' | 'checking' | 'available' | 'taken' {
  const debounced = useDebounced(query, 400);
  const same = JSON.stringify(debounced) === JSON.stringify(query);
  const q = useQuery({
    queryKey: ['availability', path, debounced],
    queryFn: ({ signal }) => api<{ available: boolean }>('GET', path, { query: debounced, signal }),
    enabled: enabled && same,
    staleTime: 0,
    gcTime: 30_000,
    retry: false,
  });
  if (!enabled) return 'idle';
  if (!same || q.isFetching) return 'checking';
  if (q.data) return q.data.available ? 'available' : 'taken';
  return 'idle';
}
