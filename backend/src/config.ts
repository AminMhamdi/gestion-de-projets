/**
 * Configuration chargée depuis les variables d'environnement et validée au
 * démarrage : l'application refuse de démarrer avec une configuration invalide.
 */
import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL est obligatoire'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET doit contenir au moins 32 caractères'),
  JWT_EXPIRES_IN_HOURS: z.coerce.number().int().min(1).max(72).default(8),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  APP_TIMEZONE: z
    .string()
    .default('Africa/Tunis')
    .refine((tz) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, 'APP_TIMEZONE doit être un fuseau IANA valide'),
  BCRYPT_COST: z.coerce.number().int().min(10).max(15).default(12),
  LOGIN_RATE_LIMIT: z.coerce.number().int().min(1).default(10),
  /** Tentatives de connexion échouées autorisées par adresse e-mail (15 min), toutes adresses IP confondues. */
  LOGIN_RATE_LIMIT_PER_EMAIL: z.coerce.number().int().min(1).default(20),
  /** Requêtes API autorisées par minute et par adresse IP. */
  API_RATE_LIMIT: z.coerce.number().int().min(10).default(600),
  /**
   * Nombre de proxys de confiance devant l'API (0 = exposée directement).
   * Ne l'activez que derrière un proxy (Nginx, Caddy…) : sinon un client pourrait
   * falsifier X-Forwarded-For et contourner la limitation des tentatives.
   */
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  /** Dossier de l'interface compilée à servir (production). Vide = API seule. */
  WEB_DIST_DIR: z.string().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Configuration invalide :');
  for (const issue of parsed.error.issues) console.error(`  - ${issue.path.join('.')}: ${issue.message}`);
  process.exit(1);
}

export const config = parsed.data;
export const isProduction = config.NODE_ENV === 'production';
