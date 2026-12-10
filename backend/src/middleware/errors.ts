import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, fromPg } from '../lib/errors.js';

export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(new AppError(404, 'ROUTE_NOT_FOUND', 'Cette adresse n’existe pas.'));
};

/** Gestionnaire central : réponse uniforme, détails internes jamais exposés. */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  let appError: AppError | null = err instanceof AppError ? err : fromPg(err);

  if (!appError && (err as { type?: string }).type === 'entity.parse.failed') {
    appError = new AppError(400, 'INVALID_JSON', 'Le corps de la requête n’est pas un JSON valide.');
  }
  if (!appError && (err as { type?: string }).type === 'entity.too.large') {
    appError = new AppError(413, 'PAYLOAD_TOO_LARGE', 'La requête est trop volumineuse.');
  }
  if (!appError) {
    req.log?.error({ err }, 'Erreur inattendue');
    appError = new AppError(500, 'INTERNAL_ERROR', 'Une erreur inattendue est survenue. Réessayez dans un instant.');
  }
  res.status(appError.status).json({
    error: {
      code: appError.code,
      message: appError.message,
      ...(appError.fields ? { fields: appError.fields } : {}),
      ...(appError.details !== undefined ? { details: appError.details } : {}),
    },
  });
};
