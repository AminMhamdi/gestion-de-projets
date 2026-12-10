/** Accès aux données via TanStack Query : cache, rechargement et invalidation cohérents. */
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  DashboardDTO,
  EmployeeOptionDTO,
  MyTasksSummaryDTO,
  Paginated,
  ProjectDTO,
  TaskDTO,
  TaskStatus,
  UserDeletionCheckDTO,
  UserDTO,
} from '@gp/shared';
import { api } from './client';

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
export type TaskQuery = Partial<Record<'q' | 'projectId' | 'statut' | 'priorite' | 'assigneeId' | 'dateFrom' | 'dateTo' | 'overdue' | 'sort' | 'order', string>> & {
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
      ['projects', 'project', 'tasks', 'tasks-summary', 'dashboard', 'users', 'employees'].map((k) =>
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
