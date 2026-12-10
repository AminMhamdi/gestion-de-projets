import { Router } from 'express';
import { userCreateSchema, userListQuerySchema, userUpdateSchema } from '@gp/shared';
import { currentUser, requireAuth, requireRole } from '../../middleware/auth.js';
import { parse, parseId } from '../../middleware/validate.js';
import * as service from './users.service.js';

export const usersRouter = Router();
usersRouter.use(requireAuth);

// Liste minimale des employés : nécessaire au chef pour affecter et filtrer.
usersRouter.get('/employees', requireRole('ADMIN', 'CHEF_PROJET'), async (_req, res) => {
  res.json({ items: await service.listEmployees() });
});

usersRouter.use(requireRole('ADMIN'));

usersRouter.get('/', async (req, res) => {
  res.json({ items: await service.listUsers(parse(userListQuerySchema, req.query)) });
});

usersRouter.post('/', async (req, res) => {
  res.status(201).json({ user: await service.createUser(parse(userCreateSchema, req.body)) });
});

usersRouter.get('/:id', async (req, res) => {
  res.json({ user: await service.getUser(parseId(req.params.id)) });
});

usersRouter.patch('/:id', async (req, res) => {
  res.json({ user: await service.updateUser(parseId(req.params.id), parse(userUpdateSchema, req.body)) });
});

usersRouter.get('/:id/deletion-check', async (req, res) => {
  res.json(await service.deletionCheck(parseId(req.params.id)));
});

usersRouter.delete('/:id', async (req, res) => {
  res.json(await service.deleteUser(parseId(req.params.id), currentUser(req).id));
});
