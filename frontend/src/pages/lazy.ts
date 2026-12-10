/**
 * Pages chargées à la demande : le premier affichage ne télécharge que le
 * nécessaire. `prefetchPage` précharge une page au survol d'un lien, et
 * `prefetchAllPages` charge le reste quand le navigateur est inactif, pour que
 * la navigation reste instantanée.
 */
import { lazy } from 'react';

const loaders = {
  dashboard: () => import('./DashboardPage').then((m) => ({ default: m.DashboardPage })),
  projects: () => import('./ProjectsPage').then((m) => ({ default: m.ProjectsPage })),
  projectDetail: () => import('./ProjectDetailPage').then((m) => ({ default: m.ProjectDetailPage })),
  tasks: () => import('./TasksPage').then((m) => ({ default: m.TasksPage })),
  calendar: () => import('./CalendarPage').then((m) => ({ default: m.CalendarPage })),
  users: () => import('./UsersPage').then((m) => ({ default: m.UsersPage })),
};

export const DashboardPage = lazy(loaders.dashboard);
export const ProjectsPage = lazy(loaders.projects);
export const ProjectDetailPage = lazy(loaders.projectDetail);
export const TasksPage = lazy(loaders.tasks);
export const CalendarPage = lazy(loaders.calendar);
export const UsersPage = lazy(loaders.users);

const byPath: Record<string, () => Promise<unknown>> = {
  '/tableau-de-bord': loaders.dashboard,
  '/projets': loaders.projects,
  '/taches': loaders.tasks,
  '/mes-taches': loaders.tasks,
  '/calendrier': loaders.calendar,
  '/utilisateurs': loaders.users,
};

const done = new Set<string>();
export function prefetchPage(path: string) {
  const load = byPath[path];
  if (!load || done.has(path)) return;
  done.add(path);
  load().catch(() => done.delete(path));
}

export function prefetchAllPages(paths: string[]) {
  const run = () => {
    paths.forEach(prefetchPage);
    loaders.projectDetail().catch(() => undefined);
  };
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 4000 });
  else window.setTimeout(run, 1500);
}
