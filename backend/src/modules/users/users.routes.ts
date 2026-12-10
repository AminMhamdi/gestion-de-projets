import { Router } from 'express';
import { z } from 'zod';
import { LIMITS, userCreateSchema, userListQuerySchema, userUpdateSchema } from '@gp/shared';
import { pool } from '../../db/pool.js';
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

const emailQuery = z.object({ email: z.string().trim().max(LIMITS.email.max + 10), excludeId: z.string().uuid().optional() });

/** Vérification préalable : cette adresse est-elle déjà utilisée ? (administrateur seulement) */
usersRouter.get('/email-available', async (req, res) => {
  const { email, excludeId } = parse(emailQuery, req.query);
  if (!email) return res.json({ available: true });
  const { rows } = await pool.query<{ taken: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM users WHERE lower(email) = lower($1) AND ($2::uuid IS NULL OR id <> $2)) AS taken`,
    [email, excludeId ?? null],
  );
  res.json({ available: !rows[0]!.taken });
});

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
