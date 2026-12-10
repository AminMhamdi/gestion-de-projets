/**
 * Authentification et contrôle des rôles. L'utilisateur est relu en base à
 * chaque requête : un compte supprimé, un rôle modifié ou un mot de passe
 * réinitialisé coupent immédiatement les sessions existantes.
 */
import type { NextFunction, Request, Response } from 'express';
import type { Role } from '@gp/shared';
import { pool } from '../db/pool.js';
import { forbidden, unauthorized } from '../lib/errors.js';
import { SESSION_COOKIE, sessionCookieOptions, verifySession } from '../lib/session.js';

export interface AuthUser {
  id: string;
  prenom: string;
  nom: string;
  email: string;
  role: Role;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string' || token === '') throw unauthorized();
  const result = verifySession(token);
  if (!result.ok) {
    res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions(), maxAge: undefined });
    throw result.reason === 'expired'
      ? unauthorized('Votre session a expiré. Reconnectez-vous pour continuer.', 'SESSION_EXPIRED')
      : unauthorized();
  }
  const { rows } = await pool.query<AuthUser & { session_version: number }>(
    'SELECT id, prenom, nom, email, role, session_version FROM users WHERE id = $1',
    [result.claims.sub],
  );
  const row = rows[0];
  if (!row || row.session_version !== result.claims.sv) {
    res.clearCookie(SESSION_COOKIE, { ...sessionCookieOptions(), maxAge: undefined });
    throw unauthorized('Votre session n’est plus valide. Reconnectez-vous.', 'SESSION_EXPIRED');
  }
  req.user = { id: row.id, prenom: row.prenom, nom: row.nom, email: row.email, role: row.role };
  next();
}

/** Autorise uniquement les rôles listés. */
export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) throw unauthorized();
    if (!roles.includes(req.user.role)) throw forbidden();
    next();
  };
}

/** Utilisateur courant (après requireAuth). */
export function currentUser(req: Request): AuthUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
