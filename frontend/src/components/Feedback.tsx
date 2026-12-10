import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, Bell, CheckCircle2, Inbox, X, XCircle } from 'lucide-react';
import { Button } from './ui';

export function FullPageLoader() {
  return (
    <div className="auth-page" role="status" aria-live="polite">
      <span className="spinner" style={{ width: 28, height: 28, color: 'var(--accent)' }} />
      <span className="sr-only">Chargement…</span>
    </div>
  );
}

export function Skeleton({ height = 16, width = '100%', style }: { height?: number; width?: number | string; style?: React.CSSProperties }) {
  return <div className="skeleton" style={{ height, width, ...style }} aria-hidden />;
}

export function LoadingRows({ rows = 5 }: { rows?: number }) {
  return (
    <div className="stack" style={{ padding: 20, gap: 14 }} role="status" aria-label="Chargement">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} height={18} width={`${90 - (i % 3) * 15}%`} />
      ))}
    </div>
  );
}

export function EmptyState({ icon, title, text, action }: { icon?: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="empty">
      <div className="empty__icon" aria-hidden>
        {icon ?? <Inbox size={26} />}
      </div>
      <p className="empty__title">{title}</p>
      {text ? <p className="empty__text">{text}</p> : null}
      {action}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="empty" role="alert">
      <div className="empty__icon" style={{ background: 'var(--danger-soft)', color: 'var(--danger)' }} aria-hidden>
        <AlertTriangle size={26} />
      </div>
      <p className="empty__title">Le chargement a échoué</p>
      <p className="empty__text">{message}</p>
      {onRetry ? <Button onClick={onRetry}>Réessayer</Button> : null}
    </div>
  );
}

export function Alert({ tone = 'danger', children }: { tone?: 'danger' | 'warning' | 'info' | 'success'; children: ReactNode }) {
  const Icon = tone === 'success' ? CheckCircle2 : AlertTriangle;
  return (
    <div className={`alert tone-${tone}`} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon size={18} style={{ flex: 'none', marginTop: 1 }} aria-hidden />
      <div>{children}</div>
    </div>
  );
}

interface Toast {
  id: number;
  kind: 'success' | 'error' | 'info';
  message: string;
}
const ToastContext = createContext<{ success: (m: string) => void; error: (m: string) => void; info: (m: string) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);
  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback(
    (kind: Toast['kind'], message: string) => {
      const id = next.current++;
      setToasts((t) => [...t.slice(-3), { id, kind, message }]);
      window.setTimeout(() => dismiss(id), kind === 'success' ? 4000 : 7000);
    },
    [dismiss],
  );
  const api = useMemo(() => ({ success: (m: string) => push('success', m), error: (m: string) => push('error', m), info: (m: string) => push('info', m) }), [push]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts" aria-live="polite" aria-relevant="additions">
        {toasts.map((t) => (
          <div key={t.id} className="toast glass" role={t.kind === 'error' ? 'alert' : 'status'}>
            {t.kind === 'success' ? (
              <CheckCircle2 size={18} className="toast__icon--success" aria-hidden />
            ) : t.kind === 'info' ? (
              <Bell size={18} className="toast__icon--info" aria-hidden />
            ) : (
              <XCircle size={18} className="toast__icon--error" aria-hidden />
            )}
            <div className="toast__body">{t.message}</div>
            <button className="btn btn--ghost btn--icon btn--sm" onClick={() => dismiss(t.id)} aria-label="Fermer la notification">
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast doit être utilisé dans ToastProvider');
  return ctx;
}
