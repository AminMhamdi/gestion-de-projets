import type { ApiErrorBody } from '@gp/shared';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields: Record<string, string> = {},
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

type Listener = (code: string) => void;
const unauthorizedListeners = new Set<Listener>();
// appelé sur un 401 (session expirée ou révoquée)
export function onUnauthorized(listener: Listener): () => void {
  unauthorizedListeners.add(listener);
  return () => unauthorizedListeners.delete(listener);
}

const forbiddenListeners = new Set<() => void>();
// Notifié quand une requête reçoit 403. Cause fréquente : une connexion avec
// un autre compte dans un autre onglet a remplacé le cookie de session (il est
// partagé par tous les onglets) ; l'application revérifie alors qui est connecté.
export function onForbidden(listener: () => void): () => void {
  forbiddenListeners.add(listener);
  return () => forbiddenListeners.delete(listener);
}

type Query = Record<string, string | number | boolean | undefined | null>;

function buildUrl(path: string, query?: Query): string {
  const url = new URL(`/api${path}`, window.location.origin);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
  }
  return url.pathname + url.search;
}

export async function api<T>(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  options: { body?: unknown; query?: Query; signal?: AbortSignal } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(buildUrl(path, options.query), {
      method,
      credentials: 'same-origin',
      headers: options.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new ApiError(0, 'NETWORK_ERROR', 'Impossible de joindre le serveur. Vérifiez votre connexion puis réessayez.');
  }
  if (res.status === 204) return undefined as T;

  let data: unknown = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const body = data as Partial<ApiErrorBody> | null;
    const e = body?.error;
    const err = new ApiError(
      res.status,
      e?.code ?? 'HTTP_ERROR',
      e?.message ?? 'Une erreur inattendue est survenue. Réessayez dans un instant.',
      e?.fields ?? {},
      (e as { details?: unknown } | undefined)?.details,
    );
    if (res.status === 401 && path !== '/auth/login') unauthorizedListeners.forEach((l) => l(err.code));
    if (res.status === 403) forbiddenListeners.forEach((l) => l());
    throw err;
  }
  return data as T;
}

export const errorMessage = (err: unknown) =>
  err instanceof ApiError ? err.message : 'Une erreur inattendue est survenue. Réessayez dans un instant.';
