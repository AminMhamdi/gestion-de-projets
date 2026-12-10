import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { loginSchema } from '@gp/shared';
import { config } from '../../config.js';
import { AppError } from '../../lib/errors.js';
import { SESSION_COOKIE, sessionCookieOptions, verifySession } from '../../lib/session.js';
import { pool } from '../../db/pool.js';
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

// Second verrou, par adresse e-mail : bloque une attaque répartie sur plusieurs adresses IP.
const emailLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.LOGIN_RATE_LIMIT_PER_EMAIL,
  standardHeaders: false,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase().slice(0, 254) : '';
    return `email:${email}`;
  },
  handler: (_req, _res, next) =>
    next(new AppError(429, 'TOO_MANY_ATTEMPTS', 'Trop de tentatives sur ce compte. Réessayez dans 15 minutes ou demandez à l’administrateur de réinitialiser le mot de passe.')),
});

authRouter.post('/login', loginLimiter, emailLimiter, async (req, res) => {
  const input = parse(loginSchema, req.body);
  const { token, user } = await service.login(input);
  res.cookie(SESSION_COOKIE, token, sessionCookieOptions());
  res.json({ user });
});

/**
 * Déconnexion : le cookie est effacé et la version de session est incrémentée,
 * ce qui invalide aussi un jeton qui aurait été copié (toutes les sessions du compte).
 */
authRouter.post('/logout', async (req, res) => {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token === 'string' && token) {
    const v = verifySession(token);
    if (v.ok) await pool.query('UPDATE users SET session_version = session_version + 1 WHERE id = $1 AND session_version = $2', [v.claims.sub, v.claims.sv]);
  }
  res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions(), maxAge: undefined });
  res.status(204).end();
});

authRouter.get('/me', requireAuth, async (req, res) => {
  res.json({ user: await service.getMe(currentUser(req).id) });
});
