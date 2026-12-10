/** Assemblage de l'application Express (sans écoute réseau : testable). */
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type RequestHandler } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { ServerResponse } from 'node:http';
import { config } from './config.js';
import { pool } from './db/pool.js';
import { AppError } from './lib/errors.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { dashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { projectsRouter } from './modules/projects/projects.routes.js';
import { tasksRouter } from './modules/tasks/tasks.routes.js';
import { usersRouter } from './modules/users/users.routes.js';

/** Les requêtes d'écriture doivent être en JSON (bloque les formulaires inter-sites). */
const requireJson: RequestHandler = (req, _res, next) => {
  const hasBody = ['POST', 'PATCH', 'PUT'].includes(req.method) && req.headers['content-length'] !== '0';
  if (hasBody && req.headers['content-type'] && !req.is('application/json')) {
    throw new AppError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Les données doivent être envoyées au format JSON.');
  }
  next();
};

const noStoreHtml = (res: ServerResponse, file: string) => {
  if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-store');
};

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          'img-src': ["'self'", 'data:'],
          'style-src': ["'self'", "'unsafe-inline'"],
        },
      },
    }),
  );
  app.use(cors({ origin: config.CORS_ORIGIN.split(',').map((s) => s.trim()), credentials: true }));
  app.use(pinoHttp({ level: config.NODE_ENV === 'test' ? 'silent' : config.LOG_LEVEL, redact: ['req.headers.cookie', 'res.headers["set-cookie"]'] }));
  app.use(requireJson);
  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  });
  app.use('/api/auth', authRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/projects', projectsRouter);
  app.use('/api/tasks', tasksRouter);
  app.use('/api/dashboard', dashboardRouter);

  // En production, l'API sert aussi l'interface compilée (même origine, cookies simples).
  if (config.WEB_DIST_DIR) {
    const dir = path.resolve(config.WEB_DIST_DIR);
    if (existsSync(path.join(dir, 'index.html'))) {
      app.use(express.static(dir, { index: false, maxAge: '1h', setHeaders: noStoreHtml }));
      app.get(/^(?!\/api\/).*/, (_req, res) => {
        res.setHeader('Cache-Control', 'no-store');
        res.sendFile(path.join(dir, 'index.html'));
      });
    }
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
