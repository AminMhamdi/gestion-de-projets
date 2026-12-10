import type { RequestHandler } from 'express';
import { badRequest } from '../lib/errors.js';

function hasNul(value: unknown, depth = 0): boolean {
  if (depth > 20) return false;
  if (typeof value === 'string') return value.includes('\u0000');
  if (Array.isArray(value)) return value.some((v) => hasNul(v, depth + 1));
  if (value && typeof value === 'object')
    return Object.entries(value).some(([k, v]) => k.includes('\u0000') || hasNul(v, depth + 1));
  return false;
}

export const rejectControlChars: RequestHandler = (req, _res, next) => {
  if (hasNul(req.body) || hasNul(req.query) || req.originalUrl.includes('%00')) {
    next(badRequest('La requête contient un caractère non autorisé (caractère nul). Retirez-le puis réessayez.'));
    return;
  }
  next();
};
