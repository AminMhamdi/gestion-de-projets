/**
 * Périmètre de visibilité par rôle (matrice des permissions) :
 * - Administrateur : tout ;
 * - Chef de projet : ses projets et leurs tâches ;
 * - Employé : les projets où il a au moins une tâche (décision A2) et ses tâches.
 * Les fragments SQL n'utilisent que des paramètres positionnels.
 */
import type { AuthUser } from '../middleware/auth.js';

export function projectScope(actor: AuthUser, alias: string, params: unknown[]): string {
  if (actor.role === 'ADMIN') return 'TRUE';
  params.push(actor.id);
  const p = `$${params.length}`;
  if (actor.role === 'CHEF_PROJET') return `${alias}.chef_id = ${p}`;
  return `EXISTS (SELECT 1 FROM tasks st WHERE st.project_id = ${alias}.id AND st.assignee_id = ${p})`;
}

export function taskScope(actor: AuthUser, taskAlias: string, projectAlias: string, params: unknown[]): string {
  if (actor.role === 'ADMIN') return 'TRUE';
  params.push(actor.id);
  const p = `$${params.length}`;
  if (actor.role === 'CHEF_PROJET') return `${projectAlias}.chef_id = ${p}`;
  return `${taskAlias}.assignee_id = ${p}`;
}

/** Échappe les jokers LIKE d'une saisie utilisateur. */
export const likePattern = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
