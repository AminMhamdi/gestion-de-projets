/** Entrées de navigation par rôle (barre latérale et recherche rapide). */
import { CalendarDays, CheckSquare, FolderKanban, LayoutDashboard, ListChecks, Users } from 'lucide-react';
import type { Role } from '@gp/shared';

export interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles: Role[];
  section: 'Principal' | 'Pilotage' | 'Administration';
  /** Affiche le nombre de tâches en retard (donnée réelle). */
  overdueBadge?: boolean;
}

export const NAV: NavItem[] = [
  { to: '/tableau-de-bord', label: 'Tableau de bord', icon: LayoutDashboard, roles: ['ADMIN', 'CHEF_PROJET'], section: 'Principal' },
  { to: '/mes-taches', label: 'Mes tâches', icon: CheckSquare, roles: ['EMPLOYE'], section: 'Principal', overdueBadge: true },
  { to: '/projets', label: 'Projets', icon: FolderKanban, roles: ['ADMIN', 'CHEF_PROJET', 'EMPLOYE'], section: 'Pilotage' },
  { to: '/taches', label: 'Tâches', icon: ListChecks, roles: ['ADMIN', 'CHEF_PROJET'], section: 'Pilotage', overdueBadge: true },
  { to: '/calendrier', label: 'Calendrier', icon: CalendarDays, roles: ['ADMIN', 'CHEF_PROJET', 'EMPLOYE'], section: 'Pilotage' },
  { to: '/utilisateurs', label: 'Utilisateurs', icon: Users, roles: ['ADMIN'], section: 'Administration' },
];
