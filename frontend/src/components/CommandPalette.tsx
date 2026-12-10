/**
 * Recherche rapide (Ctrl+K ou ⌘K) : pages, projets et tâches du périmètre de
 * l'utilisateur. Flèches pour choisir, Entrée pour ouvrir, Échap pour fermer.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence, m } from 'framer-motion';
import { CornerDownLeft, FolderKanban, ListChecks, Search } from 'lucide-react';
import type { Role } from '@gp/shared';
import { useProjects, useTasks } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { useDebounced } from '../lib/useDebounced';
import { NAV } from './navigation';

interface Item {
  id: string;
  group: 'Pages' | 'Projets' | 'Tâches';
  label: string;
  sub?: string;
  to: string;
  Icon: typeof Search;
}

const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export function useCommandPaletteShortcut(open: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        open();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  return createPortal(<AnimatePresence>{open ? <Palette onClose={onClose} /> : null}</AnimatePresence>, document.body);
}

function Palette({ onClose }: { onClose: () => void }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const term = useDebounced(q.trim(), 200);
  const searching = term.length >= 2;
  const projects = useProjects(searching ? term : undefined);
  const tasks = useTasks({ q: term, pageSize: 6, sort: 'dateLimite', order: 'asc' }, searching);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();
    return () => previous?.focus?.();
  }, []);

  const items = useMemo<Item[]>(() => {
    const role = user?.role as Role | undefined;
    const pages: Item[] = NAV.filter((n) => role && n.roles.includes(role))
      .filter((n) => !q.trim() || norm(n.label).includes(norm(q.trim())))
      .map((n) => ({ id: `page-${n.to}`, group: 'Pages', label: n.label, to: n.to, Icon: n.icon }));
    if (!searching) return pages;
    const p: Item[] = (projects.data ?? []).slice(0, 5).map((x) => ({
      id: `p-${x.id}`,
      group: 'Projets',
      label: x.nom,
      sub: `${x.avancement} % · ${x.totalTaches} tâche${x.totalTaches > 1 ? 's' : ''}`,
      to: `/projets/${x.id}`,
      Icon: FolderKanban,
    }));
    const t: Item[] = (tasks.data?.items ?? []).map((x) => ({
      id: `t-${x.id}`,
      group: 'Tâches',
      label: x.titre,
      sub: x.projectNom,
      to: `/projets/${x.projectId}`,
      Icon: ListChecks,
    }));
    return [...pages, ...p, ...t];
  }, [user, q, searching, projects.data, tasks.data]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (item: Item | undefined) => {
    if (!item) return;
    onClose();
    navigate(item.to);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => (items.length ? (a + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => (items.length ? (a - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(items[active]);
    } else if (e.key === 'Tab') {
      e.preventDefault(); // le focus reste dans la recherche
    }
  };

  const loading = searching && (projects.isFetching || tasks.isFetching);
  let lastGroup = '';

  return (
    <m.div
      className="palette-backdrop"
      exit={{ backgroundColor: 'rgba(30, 10, 20, 0)', backdropFilter: 'blur(0px)', transition: { duration: 0.15 } }}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <m.div
        className="palette"
        role="dialog"
        aria-modal="true"
        aria-label="Recherche rapide"
        initial={{ opacity: 0, y: -16, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -10, scale: 0.98 }}
        transition={{ type: 'spring', stiffness: 460, damping: 34 }}
        onKeyDown={onKey}
      >
        <div className="palette__search">
          <Search size={18} aria-hidden />
          <input
            ref={inputRef}
            className="palette__input"
            placeholder="Rechercher un projet, une tâche ou une page…"
            value={q}
            maxLength={100}
            onChange={(e) => setQ(e.target.value)}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={items[active] ? `palette-${items[active]!.id}` : undefined}
            aria-autocomplete="list"
          />
          <kbd className="kbd">Échap</kbd>
        </div>
        <ul className="palette__list" id="palette-list" role="listbox" ref={listRef}>
          {items.map((item, i) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <li key={item.id} role="presentation">
                {header ? <div className="palette__group">{header}</div> : null}
                <div
                  id={`palette-${item.id}`}
                  role="option"
                  aria-selected={i === active}
                  data-index={i}
                  className={`palette__item ${i === active ? 'is-active' : ''}`}
                  onMouseMove={() => setActive(i)}
                  onClick={() => choose(item)}
                >
                  <item.Icon size={16} aria-hidden />
                  <span className="palette__label">{item.label}</span>
                  {item.sub ? <span className="palette__sub">{item.sub}</span> : null}
                  {i === active ? <CornerDownLeft size={14} className="palette__enter" aria-hidden /> : null}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="palette__foot" aria-live="polite">
          {q.trim().length === 1
            ? 'Tapez au moins 2 caractères pour chercher dans les projets et les tâches.'
            : loading
              ? 'Recherche…'
              : items.length === 0
                ? `Aucun résultat pour « ${q.trim()} ». Vérifiez l’orthographe ou essayez un autre mot.`
                : '↑ ↓ pour choisir · Entrée pour ouvrir'}
        </div>
      </m.div>
    </m.div>
  );
}
