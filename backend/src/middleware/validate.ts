import type { z } from 'zod';
import { badRequest, fromZod } from '../lib/errors.js';

/** Valide une valeur avec un schéma Zod ; lève une erreur 400 détaillée sinon. */
export function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value);
  if (!r.success) throw fromZod(r.error);
  return r.data;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Valide un identifiant d'URL. */
export function parseId(value: unknown, label = 'Identifiant'): string {
  if (typeof value !== 'string' || !UUID_RE.test(value)) throw badRequest(`${label} invalide.`);
  return value.toLowerCase();
}
