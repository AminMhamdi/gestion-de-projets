import { Router } from 'express';
import { currentUser, requireAuth } from '../../middleware/auth.js';
import { parseId } from '../../middleware/validate.js';
import * as service from './notifications.service.js';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get('/', async (req, res) => {
  res.json(await service.listNotifications(currentUser(req)));
});

notificationsRouter.post('/tout-lu', async (req, res) => {
  await service.markAllRead(currentUser(req));
  res.status(204).end();
});

notificationsRouter.post('/:id/lu', async (req, res) => {
  await service.markRead(currentUser(req), parseId(req.params.id, 'Notification'));
  res.status(204).end();
});
