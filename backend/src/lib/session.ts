/** Émission et vérification des jetons de session (JWT HS256). */
import jwt from 'jsonwebtoken';
import { config, isProduction } from '../config.js';
import type { CookieOptions } from 'express';

export const SESSION_COOKIE = 'gp_session';

export interface SessionClaims {
  sub: string;
  sv: number; // version de session de l'utilisateur
}

export function signSession(userId: string, sessionVersion: number): string {
  return jwt.sign({ sv: sessionVersion } satisfies Omit<SessionClaims, 'sub'>, config.JWT_SECRET, {
    algorithm: 'HS256',
    subject: userId,
    expiresIn: `${config.JWT_EXPIRES_IN_HOURS}h`,
  });
}

export type VerifyResult = { ok: true; claims: SessionClaims } | { ok: false; reason: 'expired' | 'invalid' };

export function verifySession(token: string): VerifyResult {
  try {
    const payload = jwt.verify(token, config.JWT_SECRET, { algorithms: ['HS256'] });
    if (typeof payload === 'string' || typeof payload.sub !== 'string' || typeof payload.sv !== 'number') {
      return { ok: false, reason: 'invalid' };
    }
    return { ok: true, claims: { sub: payload.sub, sv: payload.sv } };
  } catch (err) {
    return { ok: false, reason: err instanceof jwt.TokenExpiredError ? 'expired' : 'invalid' };
  }
}

export function sessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'strict',
    path: '/api',
    maxAge: config.JWT_EXPIRES_IN_HOURS * 3600 * 1000,
  };
}
