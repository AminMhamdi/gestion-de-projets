import { Router } from 'express';
import { taskCreateSchema, taskListQuerySchema, taskStatusUpdateSchema, taskUpdateSchema } from '@gp/shared';
import { currentUser, requireAuth, requireRole } from '../../middleware/auth.js';
import { parse, parseId } from '../../middleware/validate.js';
import * as service from './tasks.service.js';

export const tasksRouter = Router();
tasksRouter.use(requireAuth);

tasksRouter.get('/', async (req, res) => {
  res.json(await service.listTasks(currentUser(req), parse(taskListQuerySchema, req.query)));
});

tasksRouter.get('/summary/mine', requireRole('EMPLOYE'), async (req, res) => {
  res.json(await service.myTasksSummary(currentUser(req)));
});

tasksRouter.get('/:id', async (req, res) => {
  res.json({ task: await service.getTask(currentUser(req), parseId(req.params.id, 'Tâche')) });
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
