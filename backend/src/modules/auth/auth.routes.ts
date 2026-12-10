import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { loginSchema } from '@gp/shared';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { SESSION_COOKIE, sessionCookieOptions } from '../../lib/session.js';
import { currentUser, requireAuth } from '../../middleware/auth.js';
import { parse } from '../../middleware/validate.js';
import * as service from './auth.service.js';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.LOGIN_RATE_LIMIT,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  handler: (_req, _res, next) =>
    next(new AppError(429, 'TOO_MANY_ATTEMPTS', 'Trop de tentatives de connexion. Réessayez dans 15 minutes.')),
});

authRouter.post('/login', loginLimiter, async (req, res) => {
  const input = parse(loginSchema, req.body);
  const { token, user } = await service.login(input);
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
  res.json({ user });
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions(), maxAge: undefined });
  res.status(204).end();
});

authRouter.get('/me', requireAuth, async (req, res) => {
  res.json({ user: await service.getMe(currentUser(req).id) });
});
