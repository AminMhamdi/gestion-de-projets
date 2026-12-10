import { Router } from 'express';
import { currentUser, requireAuth, requireRole } from '../../middleware/auth.js';
import { getDashboard } from './dashboard.service.js';

export const dashboardRouter = Router();
dashboardRouter.get('/', requireAuth, requireRole('ADMIN', 'CHEF_PROJET'), async (req, res) => {
  res.json(await getDashboard(currentUser(req)));
});
