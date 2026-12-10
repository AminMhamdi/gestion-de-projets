import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { LoginInput, UserDTO } from '@gp/shared';
import { api, ApiError, onForbidden, onUnauthorized } from '../api/client';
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

  // Le cookie de session est partagé par tous les onglets : si un autre onglet
  // se connecte avec un autre compte (ou se déconnecte), cet onglet doit le
  // savoir, sinon il afficherait un rôle qui n'est plus le bon (erreurs 403).
  const channel = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel('gp-auth');
    channel.current = ch;
    ch.onmessage = () => void qc.invalidateQueries({ queryKey: qk.me });
    return () => {
      ch.close();
      channel.current = null;
    };
  }, [qc]);
  const announce = useCallback(() => channel.current?.postMessage('changed'), []);

  // Revérifie l'identité au retour sur l'onglet et après un refus 403.
  useEffect(() => {
    let last = 0;
    const recheck = () => {
      if (Date.now() - last < 2000) return;
      last = Date.now();
      void qc.invalidateQueries({ queryKey: qk.me });
    };
    const onVisible = () => document.visibilityState === 'visible' && recheck();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', recheck);
    const off = onForbidden(recheck);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', recheck);
      off();
    };
  }, [qc]);

  // Si le compte connecté a changé (autre onglet), on repart d'un cache vide.
  const identity = me.data ? `${me.data.id}:${me.data.role}` : null;
  const previous = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (previous.current !== undefined && previous.current !== identity) {
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
    }
    previous.current = identity;
  }, [identity, qc]);

  const login = useCallback(
    async (input: LoginInput) => {
      const { user } = await api<{ user: UserDTO }>('POST', '/auth/login', { body: input });
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      qc.setQueryData(qk.me, user);
      setSessionMessage(null);
      announce();
      return user;
    },
    [qc, announce],
  );

  const logout = useCallback(async () => {
    try {
      await api('POST', '/auth/logout');
    } finally {
      qc.setQueryData(qk.me, null);
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'me' });
      announce();
    }
  }, [qc, announce]);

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
