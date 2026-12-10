import { z } from 'zod';
import { TASK_PRIORITIES, TASK_STATUSES } from './enums.js';
import { isValidISODate, normalizeLabel } from './rules.js';

export const LIMITS = {
  personName: { min: 1, max: 60 },
  email: { max: 254 },
  password: { min: 8, max: 72 },
  projectName: { min: 3, max: 100 },
  taskTitle: { min: 3, max: 150 },
  description: { max: 2000 },
  search: { max: 100 },
  pageSize: { max: 100 },
} as const;

const uuid = (label: string) => z.string({ error: `${label} est obligatoire.` }).uuid(`${label} est invalide.`);

const requiredText = (label: string, min: number, max: number) =>
  z
    .string({ error: `${label} est obligatoire.` })
    .transform(normalizeLabel)
    .pipe(
      z
        .string()
        .min(1, `${label} est obligatoire.`)
        .min(min, `${label} doit contenir au moins ${min} caractères.`)
        .max(max, `${label} ne doit pas dépasser ${max} caractères.`),
    );

// chaîne vide → null
const optionalDescription = z
  .union([z.string(), z.null()])
  .optional()
  .transform((v) => (v == null ? null : v.trim() === '' ? null : v.trim()))
  .pipe(
    z
      .string()
      .max(LIMITS.description.max, `La description ne doit pas dépasser ${LIMITS.description.max} caractères.`)
      .nullable(),
  );

const personName = (label: string) =>
  requiredText(label, LIMITS.personName.min, LIMITS.personName.max).pipe(
    z.string().regex(/^[\p{L}][\p{L}' -]*$/u, `${label} ne doit contenir que des lettres, espaces, tirets ou apostrophes.`),
  );

export const emailSchema = z
  .string({ error: "L'adresse e-mail est obligatoire." })
  .trim()
  .toLowerCase()
  .min(1, "L'adresse e-mail est obligatoire.")
  .max(LIMITS.email.max, "L'adresse e-mail est trop longue.")
  .pipe(z.email("Saisissez une adresse e-mail valide, par exemple prenom.nom@entreprise.com."));

export const passwordSchema = z
  .string({ error: 'Le mot de passe est obligatoire.' })
  .min(LIMITS.password.min, `Le mot de passe doit contenir au moins ${LIMITS.password.min} caractères.`)
  .refine((v) => new TextEncoder().encode(v).length <= LIMITS.password.max, {
    message: `Le mot de passe ne doit pas dépasser ${LIMITS.password.max} octets.`,
  })
  .refine((v) => /\p{L}/u.test(v) && /\d/.test(v), {
    message: 'Le mot de passe doit contenir au moins une lettre et un chiffre.',
  });

export const isoDateSchema = (label: string) =>
  z
    .string({ error: `${label} est obligatoire.` })
    .min(1, `${label} est obligatoire.`)
    .refine(isValidISODate, `${label} doit être une date valide (JJ/MM/AAAA).`);

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string({ error: 'Le mot de passe est obligatoire.' }).min(1, 'Le mot de passe est obligatoire.').max(200),
});
export type LoginInput = z.infer<typeof loginSchema>;

// A11 : pas de création d'administrateur depuis l'interface
export const MANAGEABLE_ROLES = ['CHEF_PROJET', 'EMPLOYE'] as const;
const manageableRole = z.enum(MANAGEABLE_ROLES, { error: 'Choisissez le rôle : Chef de projet ou Employé.' });

export const userCreateSchema = z.object({
  prenom: personName('Le prénom'),
  nom: personName('Le nom'),
  email: emailSchema,
  role: manageableRole,
  password: passwordSchema,
});
export type UserCreateInput = z.infer<typeof userCreateSchema>;

export const userUpdateSchema = z
  .object({
    prenom: personName('Le prénom'),
    nom: personName('Le nom'),
    email: emailSchema,
    role: manageableRole,
    password: passwordSchema,
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Aucune modification à enregistrer.' });
export type UserUpdateInput = z.infer<typeof userUpdateSchema>;

export const userListQuerySchema = z.object({
  q: z.string().trim().max(LIMITS.search.max).optional(),
  role: z.enum(['ADMIN', 'CHEF_PROJET', 'EMPLOYE']).optional(),
});

const DATE_ORDER_MESSAGE = 'La date de fin doit être postérieure ou égale à la date de début.';

export const projectCreateSchema = z
  .object({
    nom: requiredText('Le nom du projet', LIMITS.projectName.min, LIMITS.projectName.max),
    description: optionalDescription,
    dateDebut: isoDateSchema('La date de début'),
    dateFin: isoDateSchema('La date de fin'),
  })
  .refine((v) => !isValidISODate(v.dateDebut) || !isValidISODate(v.dateFin) || v.dateFin >= v.dateDebut, {
    message: DATE_ORDER_MESSAGE,
    path: ['dateFin'],
  });
export type ProjectCreateInput = z.infer<typeof projectCreateSchema>;

export const projectUpdateSchema = z
  .object({
    nom: requiredText('Le nom du projet', LIMITS.projectName.min, LIMITS.projectName.max),
    description: optionalDescription,
    dateDebut: isoDateSchema('La date de début'),
    dateFin: isoDateSchema('La date de fin'),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Aucune modification à enregistrer.' })
  .refine((v) => !v.dateDebut || !v.dateFin || v.dateFin >= v.dateDebut, { message: DATE_ORDER_MESSAGE, path: ['dateFin'] });
export type ProjectUpdateInput = z.infer<typeof projectUpdateSchema>;

const taskStatus = z.enum(TASK_STATUSES, { error: 'Choisissez un statut : Non commencée, En cours ou Terminée.' });
const taskPriority = z.enum(TASK_PRIORITIES, { error: 'Choisissez une priorité : Faible, Moyenne ou Haute.' });
const optionalAssignee = z
  .union([z.literal(''), z.null(), z.string().uuid("L'employé sélectionné est invalide.")])
  .optional()
  .transform((v) => (v === '' || v == null ? null : v));

export const taskCreateSchema = z.object({
  projectId: uuid('Le projet'),
  titre: requiredText('Le titre', LIMITS.taskTitle.min, LIMITS.taskTitle.max),
  description: optionalDescription,
  priorite: taskPriority.default('MOYENNE'),
  // une tâche commence toujours « Non commencée » : le statut évolue ensuite
  statut: z
    .literal('NON_COMMENCEE', { error: 'Une nouvelle tâche est toujours créée avec le statut « Non commencée ».' })
    .default('NON_COMMENCEE'),
  dateLimite: isoDateSchema('La date limite'),
  assigneeId: optionalAssignee,
});
export type TaskCreateInput = z.input<typeof taskCreateSchema>;

// formulaire de l'interface : en modification le statut est libre
export const taskFormSchema = taskCreateSchema.extend({ statut: taskStatus });

export const taskUpdateSchema = z
  .object({
    titre: requiredText('Le titre', LIMITS.taskTitle.min, LIMITS.taskTitle.max),
    description: optionalDescription,
    priorite: taskPriority,
    statut: taskStatus,
    dateLimite: isoDateSchema('La date limite'),
    assigneeId: optionalAssignee,
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Aucune modification à enregistrer.' });
export type TaskUpdateInput = z.input<typeof taskUpdateSchema>;

export const taskStatusUpdateSchema = z.object({ statut: taskStatus }).strict();

export const TASK_SORT_FIELDS = ['dateLimite', 'priorite', 'statut', 'titre', 'createdAt'] as const;

export const taskListQuerySchema = z
  .object({
    q: z.string().trim().max(LIMITS.search.max, 'La recherche est trop longue.').optional(),
    projectId: z.string().uuid('Projet invalide.').optional(),
    statut: taskStatus.optional(),
    priorite: taskPriority.optional(),
    assigneeId: z.union([z.literal('none'), z.string().uuid('Membre invalide.')]).optional(),
    dateFrom: isoDateSchema('La date de début').optional(),
    dateTo: isoDateSchema('La date de fin').optional(),
    overdue: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
    dueSoon: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
    sort: z.enum(TASK_SORT_FIELDS).default('dateLimite'),
    order: z.enum(['asc', 'desc']).default('asc'),
    page: z.coerce.number().int().min(1).max(10_000).default(1),
    pageSize: z.coerce.number().int().min(1).max(LIMITS.pageSize.max).default(20),
  })
  .refine((v) => !v.dateFrom || !v.dateTo || v.dateFrom <= v.dateTo, {
    message: 'La date de fin doit être postérieure ou égale à la date de début.',
    path: ['dateTo'],
  })
  .refine((v) => !(v.overdue === true && v.dueSoon === true), {
    message: 'Une tâche ne peut pas être à la fois en retard et à échéance proche : choisissez un seul de ces deux filtres.',
    path: ['dueSoon'],
  });
export type TaskListQuery = z.infer<typeof taskListQuerySchema>;
