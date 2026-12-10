import { Router } from 'express';
import { z } from 'zod';
import {
  LIMITS,
  normalizeLabel,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  taskCreateSchema,
  taskListQuerySchema,
  taskStatusUpdateSchema,
  taskUpdateSchema,
  todayISO,
} from '@gp/shared';
import { config } from '../../config.js';
import { toCsv } from '../../lib/csv.js';
import { pool } from '../../db/pool.js';
import { assertOwnProject } from '../projects/projects.service.js';
import { currentUser, requireAuth, requireRole } from '../../middleware/auth.js';
import { parse, parseId } from '../../middleware/validate.js';
import * as service from './tasks.service.js';

export const tasksRouter = Router();
tasksRouter.use(requireAuth);

tasksRouter.get('/', async (req, res) => {
  res.json(await service.listTasks(currentUser(req), parse(taskListQuerySchema, req.query)));
});

const frDate = (iso: string) => iso.split('-').reverse().join('/');

/** Export CSV de la liste filtrée (mêmes filtres et même périmètre que la liste). */
tasksRouter.get('/export.csv', async (req, res) => {
  const query = parse(taskListQuerySchema, req.query);
  const { items, truncated } = await service.exportTasks(currentUser(req), query);
  const csv = toCsv(
    ['Projet', 'Tâche', 'Statut', 'Priorité', 'Date limite', 'Assignée à', 'En retard', 'Échéance proche', 'Description'],
    items.map((t) => [
      t.projectNom,
      t.titre,
      TASK_STATUS_LABELS[t.statut],
      TASK_PRIORITY_LABELS[t.priorite],
      frDate(t.dateLimite),
      t.assignee ? `${t.assignee.prenom} ${t.assignee.nom}` : 'Non assignée',
      t.enRetard ? 'Oui' : 'Non',
      t.echeanceProche ? 'Oui' : 'Non',
      t.description ?? '',
    ]),
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="taches-${todayISO(config.APP_TIMEZONE)}.csv"`);
  if (truncated) res.setHeader('X-Export-Truncated', String(service.EXPORT_MAX_ROWS));
  res.send(csv);
});

const titleQuery = z.object({
  projectId: z.string().uuid('Projet invalide.'),
  titre: z.string().max(LIMITS.taskTitle.max + 50),
  excludeId: z.string().uuid().optional(),
});

/** Vérification préalable : ce titre est-il libre dans ce projet (du chef) ? */
tasksRouter.get('/title-available', requireRole('CHEF_PROJET'), async (req, res) => {
  const { projectId, titre, excludeId } = parse(titleQuery, req.query);
  await assertOwnProject(currentUser(req), projectId);
  const clean = normalizeLabel(titre);
  if (clean.length < LIMITS.taskTitle.min) return res.json({ available: true });
  const { rows } = await pool.query<{ taken: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM tasks WHERE project_id = $1 AND lower(btrim(titre)) = lower($2) AND ($3::uuid IS NULL OR id <> $3)) AS taken`,
    [projectId, clean, excludeId ?? null],
  );
  res.json({ available: !rows[0]!.taken });
});

tasksRouter.get('/summary/mine', requireRole('EMPLOYE'), async (req, res) => {
  res.json(await service.myTasksSummary(currentUser(req)));
});

tasksRouter.get('/:id', async (req, res) => {
  res.json({ task: await service.getTask(currentUser(req), parseId(req.params.id, 'Tâche')) });
});

tasksRouter.get('/:id/history', async (req, res) => {
  res.json({ history: await service.getTaskHistory(currentUser(req), parseId(req.params.id, 'Tâche')) });
});

tasksRouter.post('/', requireRole('CHEF_PROJET'), async (req, res) => {
  res.status(201).json({ task: await service.createTask(currentUser(req), parse(taskCreateSchema, req.body)) });
});

tasksRouter.patch('/:id/status', requireRole('CHEF_PROJET', 'EMPLOYE'), async (req, res) => {
  const { statut } = parse(taskStatusUpdateSchema, req.body);
  res.json({ task: await service.updateTaskStatus(currentUser(req), parseId(req.params.id, 'Tâche'), statut) });
});

tasksRouter.patch('/:id', requireRole('CHEF_PROJET'), async (req, res) => {
  const id = parseId(req.params.id, 'Tâche');
  res.json({ task: await service.updateTask(currentUser(req), id, parse(taskUpdateSchema, req.body)) });
});

tasksRouter.delete('/:id', requireRole('CHEF_PROJET'), async (req, res) => {
  await service.deleteTask(currentUser(req), parseId(req.params.id, 'Tâche'));
  res.status(204).end();
});
