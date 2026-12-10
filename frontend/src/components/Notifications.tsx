import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AnimatePresence, m } from 'framer-motion';
import {
  AlarmClock,
  Bell,
  CalendarClock,
  CalendarX2,
  CheckCheck,
  CircleCheckBig,
  FolderPlus,
  FolderX,
  Pencil,
  RefreshCw,
  Trash2,
  UserMinus,
  UserPlus,
  UserX,
  type LucideIcon,
} from 'lucide-react';
import type { NotificationDTO, NotificationListDTO, NotificationType, Role } from '@gp/shared';
import { notificationApi, useNotifications } from '../api/hooks';
import { useToast } from './Feedback';

const LOOK: Record<NotificationType, { icon: LucideIcon; tone: 'info' | 'success' | 'warning' | 'danger' | 'neutral' }> = {
  TACHE_ASSIGNEE: { icon: UserPlus, tone: 'info' },
  TACHE_RETIREE: { icon: UserMinus, tone: 'neutral' },
  TACHE_MODIFIEE: { icon: Pencil, tone: 'info' },
  TACHE_SUPPRIMEE: { icon: Trash2, tone: 'neutral' },
  STATUT_CHANGE: { icon: RefreshCw, tone: 'info' },
  PROJET_TERMINE: { icon: CircleCheckBig, tone: 'success' },
  ECHEANCE_PROCHE: { icon: AlarmClock, tone: 'warning' },
  TACHE_EN_RETARD: { icon: AlarmClock, tone: 'danger' },
  FIN_PROJET_PROCHE: { icon: CalendarClock, tone: 'warning' },
  FIN_PROJET_DEPASSEE: { icon: CalendarX2, tone: 'danger' },
  PROJET_CREE: { icon: FolderPlus, tone: 'success' },
  PROJET_SUPPRIME: { icon: FolderX, tone: 'neutral' },
  TACHE_SANS_RESPONSABLE: { icon: UserX, tone: 'warning' },
};

// où mène un clic : la page où l'on peut agir, ou nulle part si l'objet n'existe plus
function linkFor(n: NotificationDTO, role: Role): string | null {
  if (n.type === 'TACHE_RETIREE' || n.type === 'TACHE_SUPPRIMEE' || n.type === 'PROJET_SUPPRIME') return null;
  if (role === 'EMPLOYE') return n.taskId ? '/mes-taches' : null;
  return n.projectId ? `/projets/${n.projectId}` : null;
}

const rtf = new Intl.RelativeTimeFormat('fr', { numeric: 'auto' });
function ago(iso: string, now: number): string {
  const s = Math.round((new Date(iso).getTime() - now) / 1000);
  if (s > -60) return 'à l’instant';
  if (s > -3600) return rtf.format(Math.round(s / 60), 'minute');
  if (s > -86_400) return rtf.format(Math.round(s / 3600), 'hour');
  if (s > -7 * 86_400) return rtf.format(Math.round(s / 86_400), 'day');
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

function useMarkRead() {
  const qc = useQueryClient();
  const patch = (fn: (d: NotificationListDTO) => NotificationListDTO) =>
    qc.setQueryData<NotificationListDTO>(['notifications'], (d) => (d ? fn(d) : d));
  const one = useMutation({
    mutationFn: notificationApi.markRead,
    onMutate: (id: string) =>
      patch((d) => {
        const target = d.items.find((n) => n.id === id);
        if (!target || target.lu) return d;
        return { items: d.items.map((n) => (n.id === id ? { ...n, lu: true } : n)), nonLues: Math.max(0, d.nonLues - 1) };
      }),
    onError: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  const all = useMutation({
    mutationFn: notificationApi.markAllRead,
    onMutate: () => patch((d) => ({ items: d.items.map((n) => ({ ...n, lu: true })), nonLues: 0 })),
    onError: () => qc.invalidateQueries({ queryKey: ['notifications'] }),
  });
  return { one, all };
}

// petite alerte quand une notification arrive pendant qu'on travaille
function useArrivalToast(items: NotificationDTO[] | undefined) {
  const toast = useToast();
  const seen = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!items) return;
    const unread = items.filter((n) => !n.lu);
    if (seen.current === null) {
      seen.current = new Set(items.map((n) => n.id));
      return;
    }
    const fresh = unread.filter((n) => !seen.current!.has(n.id));
    for (const n of items) seen.current.add(n.id);
    if (fresh.length === 1) toast.info(fresh[0]!.message);
    else if (fresh.length > 1) toast.info(`${fresh.length} nouvelles notifications.`);
  }, [items, toast]);
}

export function NotificationBell({ role }: { role: Role }) {
  const [open, setOpen] = useState(false);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [pos, setPos] = useState<CSSProperties>({});
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const query = useNotifications(true);
  const { one, all } = useMarkRead();
  useArrivalToast(query.data?.items);
  const unread = query.data?.nonLues ?? 0;
  const items = (query.data?.items ?? []).filter((n) => !onlyUnread || !n.lu);
  const now = Date.now();

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = buttonRef.current?.getBoundingClientRect();
      if (!r) return;
      const sidebar = buttonRef.current?.closest('.sidebar')?.getBoundingClientRect();
      setPos({ left: (sidebar?.right ?? r.right) + 12, top: Math.max(12, r.top - 8) });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    void query.refetch();
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!buttonRef.current?.contains(t) && !panelRef.current?.contains(t)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const openItem = (n: NotificationDTO) => {
    if (!n.lu) one.mutate(n.id);
    const to = linkFor(n, role);
    if (to) {
      setOpen(false);
      navigate(to);
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`btn btn--ghost btn--icon btn--sm notif-bell ${unread ? 'has-unread' : ''}`}
        aria-label={unread ? `Notifications : ${unread} non lue${unread > 1 ? 's' : ''}` : 'Notifications'}
        title="Notifications"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <m.span key={unread} initial={unread ? { rotate: -18 } : false} animate={{ rotate: 0 }} transition={{ type: 'spring', stiffness: 300, damping: 6 }} style={{ display: 'grid' }}>
          <Bell size={17} aria-hidden />
        </m.span>
        {unread ? <span className="notif-bell__count">{unread > 99 ? '99+' : unread}</span> : null}
      </button>
      {createPortal(
        <AnimatePresence>
          {open ? (
            <m.div
              ref={panelRef}
              className="notif-panel"
              role="dialog"
              aria-label="Notifications"
              style={pos}
              initial={{ opacity: 0, x: -10, scale: 0.97 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: -8, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            >
              <div className="notif-panel__head">
                <div className="notif-panel__title">Notifications</div>
                <button type="button" className="notif-panel__all" onClick={() => all.mutate()} disabled={unread === 0}>
                  <CheckCheck size={15} aria-hidden /> Tout marquer comme lu
                </button>
              </div>
              <div className="notif-panel__tabs" role="tablist" aria-label="Filtre">
                <button type="button" role="tab" aria-selected={!onlyUnread} onClick={() => setOnlyUnread(false)}>
                  Toutes
                </button>
                <button type="button" role="tab" aria-selected={onlyUnread} onClick={() => setOnlyUnread(true)}>
                  Non lues{unread ? ` (${unread})` : ''}
                </button>
              </div>
              <div className="notif-panel__list">
                {query.isPending ? (
                  <div className="notif-panel__empty">Chargement…</div>
                ) : query.isError ? (
                  <div className="notif-panel__empty">Impossible de charger les notifications. Réessayez dans un instant.</div>
                ) : items.length === 0 ? (
                  <div className="notif-panel__empty">
                    <Bell size={22} aria-hidden />
                    {onlyUnread ? 'Vous avez tout lu.' : 'Aucune notification pour le moment.'}
                  </div>
                ) : (
                  items.map((n) => {
                    const { icon: Icon, tone } = LOOK[n.type];
                    const link = linkFor(n, role);
                    return (
                      <button key={n.id} type="button" className={`notif ${n.lu ? '' : 'is-unread'} ${link ? '' : 'is-static'}`} onClick={() => openItem(n)}>
                        <span className={`notif__icon tone-${tone}`} aria-hidden>
                          <Icon size={16} />
                        </span>
                        <span className="notif__body">
                          <span className="notif__msg">{n.message}</span>
                          <span className="notif__time">{ago(n.createdAt, now)}</span>
                        </span>
                        {n.lu ? null : <span className="notif__dot" aria-label="non lue" />}
                      </button>
                    );
                  })
                )}
              </div>
            </m.div>
          ) : null}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
}
