/**
 * Erreurs applicatives : chaque erreur porte un code HTTP, un code stable
 * exploitable par le frontend et un message clair qui explique comment corriger.
 */
import type { ZodError } from 'zod';

export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, string>,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const badRequest = (message: string, fields?: Record<string, string>) =>
  new AppError(400, 'VALIDATION_ERROR', message, fields);
export const unauthorized = (message = 'Veuillez vous connecter pour continuer.', code = 'UNAUTHENTICATED') =>
  new AppError(401, code, message);
export const forbidden = (message = "Vous n'avez pas l'autorisation d'effectuer cette action.") =>
  new AppError(403, 'FORBIDDEN', message);
export const notFound = (message: string) => new AppError(404, 'NOT_FOUND', message);
export const conflict = (code: string, message: string, fields?: Record<string, string>, details?: unknown) =>
  new AppError(409, code, message, fields, details);

/** Convertit une erreur Zod en 400 avec un message par champ. */
export function fromZod(error: ZodError): AppError {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    if (!fields[key]) fields[key] = issue.message;
  }
  const first = Object.values(fields)[0] ?? 'Données invalides.';
  return badRequest(Object.keys(fields).length > 1 ? 'Certains champs sont invalides. Corrigez-les puis réessayez.' : first, fields);
}

/** Traduction des violations de contraintes PostgreSQL (filet de sécurité). */
const CONSTRAINT_ERRORS: Record<string, () => AppError> = {
  users_email_unique: () =>
    conflict('EMAIL_TAKEN', 'Cette adresse e-mail est déjà utilisée par un autre compte.', {
      email: 'Cette adresse e-mail est déjà utilisée.',
    }),
  projects_nom_unique: () =>
    conflict('PROJECT_NAME_TAKEN', 'Un projet porte déjà ce nom. Choisissez un nom différent.', {
      nom: 'Un projet porte déjà ce nom.',
    }),
  tasks_titre_unique_per_project: () =>
    conflict('TASK_TITLE_TAKEN', 'Une tâche porte déjà ce titre dans ce projet.', {
      titre: 'Une tâche porte déjà ce titre dans ce projet.',
    }),
  tasks_project_id_fkey: () =>
    conflict('PROJECT_NOT_EMPTY', 'Ce projet contient des tâches : supprimez-les avant de supprimer le projet.'),
  projects_chef_id_fkey: () =>
    conflict('CHEF_HAS_PROJECTS', 'Ce chef de projet dirige encore des projets : il ne peut pas être supprimé.'),
  tasks_assignee_id_fkey: () =>
    conflict('ASSIGNEE_NOT_FOUND', 'L’employé sélectionné n’existe plus. Rechargez la page et choisissez un autre employé.', {
      assigneeId: 'Cet employé n’existe plus.',
    }),
  tasks_assignee_role: () =>
    new AppError(422, 'INVALID_ASSIGNEE', 'Une tâche ne peut être assignée qu’à un employé.', {
      assigneeId: 'Choisissez un employé.',
    }),
  projects_chef_role: () => new AppError(422, 'INVALID_CHEF', 'Le responsable du projet doit être un chef de projet.'),
  users_delete_tasks_in_progress: () =>
    conflict('USER_HAS_TASKS_IN_PROGRESS', 'Cet employé a des tâches en cours : il ne peut pas être supprimé.'),
  users_role_change_chef: () =>
    conflict('ROLE_CHANGE_BLOCKED', 'Ce chef de projet dirige encore des projets : son rôle ne peut pas changer.', {
      role: 'Ce chef dirige encore des projets.',
    }),
  users_role_change_employe: () =>
    conflict('ROLE_CHANGE_BLOCKED', 'Cet employé a encore des tâches assignées : son rôle ne peut pas changer.', {
      role: 'Cet employé a encore des tâches assignées.',
    }),
};

interface PgError {
  code?: string;
  constraint?: string;
}

export function fromPg(err: unknown): AppError | null {
  const e = err as PgError;
  if (!e || typeof e.code !== 'string' || !/^[0-9A-Z]{5}$/.test(e.code)) return null;
  if (e.constraint && CONSTRAINT_ERRORS[e.constraint]) return CONSTRAINT_ERRORS[e.constraint]!();
  if (e.code === '23505') return conflict('DUPLICATE', 'Cet élément existe déjà.');
  if (e.code === '23503') return conflict('REFERENCE_ERROR', 'Cet élément est lié à d’autres données et ne peut pas être modifié ainsi.');
  if (e.code === '23514' || e.code === '23502' || e.code === '22001')
    return badRequest('Les données envoyées ne respectent pas les règles de saisie.');
  if (e.code === '22P02') return badRequest('Identifiant ou valeur invalide.');
  if (e.code === '22021' || e.code === '22P05')
    return badRequest('Le texte contient des caractères non autorisés. Retirez-les puis réessayez.');
  if (e.code === '22007' || e.code === '22008')
    return badRequest('Date invalide. Utilisez une date réelle au format JJ/MM/AAAA.');
  return null;
}
