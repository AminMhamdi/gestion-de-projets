/**
 * Contexte d'authentification : l'utilisateur courant vient de /api/auth/me.
 * Une réponse 401 n'importe où (session expirée ou révoquée) renvoie à la
 * connexion avec un message explicite.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { LoginInput, UserDTO } from '@gp/shared';
import { api, ApiError, onUnauthorized } from '../api/client';
import { qk } from '../api/hooks';

interface AuthState {
  user: UserDTO | null;
  loading: boolean;
  sessionMessage: string | null;
  login: (input: LoginInput) => Promise<UserDTO>;
  logout: () => Promise<void>;
  clearSessionMessage: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [sessionMessage, setSessionMessage] = useState<string | null>(null);

  const me = useQuery({
    queryKey: qk.me,
    queryFn: async () => {
      try {
        return (await api<{ user: UserDTO }>('GET', '/auth/me')).user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) return null;
        throw err;
      }
    },
    staleTime: Infinity,
    retry: 1,
  });

  useEffect(
    () =>
      onUnauthorized((code) => {
        if (qc.getQueryData(qk.me)) {
          setSessionMessage(
            code === 'SESSION_EXPIRED'
              ? 'Votre session a expiré. Reconnectez-vous pour continuer.'
              : 'Vous avez été déconnecté. Reconnectez-vous pour continuer.',
          );
        }
        qc.setQueryData(qk.me, null);
        qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      }),
    [qc],
  );

  const login = useCallback(
    async (input: LoginInput) => {
      const { user } = await api<{ user: UserDTO }>('POST', '/auth/login', { body: input });
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      qc.setQueryData(qk.me, user);
      setSessionMessage(null);
      return user;
    },
    [qc],
  );

  const logout = useCallback(async () => {
    try {
      await api('POST', '/auth/logout');
    } finally {
      qc.setQueryData(qk.me, null);
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    }
  }, [qc]);

  const value = useMemo<AuthState>(
    () => ({
      user: me.data ?? null,
      loading: me.isPending,
      sessionMessage,
      login,
      logout,
      clearSessionMessage: () => setSessionMessage(null),
    }),
    [me.data, me.isPending, sessionMessage, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth doit être utilisé dans AuthProvider');
  return ctx;
}
