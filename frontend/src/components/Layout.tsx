/** Coque de l'application : fond animé, barre latérale en verre, transitions entre les pages. */
import { Suspense, useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { m } from 'framer-motion';
import { LogOut, Search } from 'lucide-react';
import { useDashboard, useMyTasksSummary } from '../api/hooks';
import type { Role } from '@gp/shared';
import { useAuth } from '../auth/AuthContext';
import { fullName, initials, ROLE_LABELS } from '../lib/format';
import { Button } from './ui';
import { SettingsMenu } from './Settings';
import { CommandPalette, useCommandPaletteShortcut } from './CommandPalette';
import { NAV } from './navigation';
import { LoadingRows } from './Feedback';
import { TopProgress } from './TopProgress';
import { prefetchAllPages, prefetchPage } from '../pages/lazy';

/** Affiché pendant le tout premier chargement d'une page (quelques millisecondes en général). */
function PageFallback() {
  return (
    <div className="glass page-fallback">
      <LoadingRows rows={4} />
    </div>
  );
}

/** Nombre de tâches en retard dans le périmètre de l'utilisateur. */
function useOverdueCount(role: Role): number {
  const dash = useDashboard(role !== 'EMPLOYE');
  const mine = useMyTasksSummary(role === 'EMPLOYE');
  return (role === 'EMPLOYE' ? mine.data?.enRetard : dash.data?.tachesEnRetard) ?? 0;
}

export function Backdrop() {
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    // La photo est optionnelle : sans elle, un dégradé discret reste affiché.
    const img = new Image();
    img.onload = () => setLoaded(true);
    img.src = '/background.jpg';
  }, []);
  return (
    <div className="backdrop" aria-hidden>
      <div className="backdrop__mesh" />
      <div className={`backdrop__photo ${loaded ? 'is-loaded' : ''}`} style={loaded ? ({ '--backdrop-url': "url('/background.jpg')" } as React.CSSProperties) : undefined} />
      <div className="backdrop__veil" />
      <div className="backdrop__grain" />
    </div>
  );
}

export function Logo() {
  return (
    <svg className="brand__logo" viewBox="0 0 64 64" aria-hidden>
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f9a8d4" />
          <stop offset="1" stopColor="#a855f7" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#lg)" />
      <path d="M18 22h28M18 32h20M18 42h12" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      <circle cx="44" cy="42" r="5" fill="#fff" />
    </svg>
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [leaving, setLeaving] = useState(false);
  const location = useLocation();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const openPalette = useCallback(() => setPaletteOpen(true), []);
  useCommandPaletteShortcut(openPalette);
  const overdue = useOverdueCount(user?.role ?? 'EMPLOYE');
  const role = user?.role;
  useEffect(() => {
    if (role) prefetchAllPages(NAV.filter((n) => n.roles.includes(role)).map((n) => n.to));
  }, [role]);
  if (!user) return null;
  const items = NAV.filter((n) => n.roles.includes(user.role));
  const sections = [...new Set(items.map((i) => i.section))];
  const doLogout = async () => {
    setLeaving(true);
    try {
      await logout();
    } finally {
      navigate('/connexion', { replace: true });
    }
  };

  return (
    <>
      <TopProgress />
      <a className="skip-link" href="#contenu">
        Aller au contenu
      </a>
      <div className="shell">
        <aside className="sidebar glass glass--chrome" aria-label="Navigation principale">
          <div className="brand">
            <Logo />
            <div className="brand__text">
              <div className="brand__name">Gestion de projets</div>
              <div className="brand__sub">Espace de travail</div>
            </div>
          </div>
          <button type="button" className="search-trigger" onClick={openPalette} aria-label="Recherche rapide (Ctrl+K)">
            <Search size={15} aria-hidden />
            <span>Rechercher…</span>
            <kbd className="kbd">Ctrl K</kbd>
          </button>
          {sections.map((section) => (
            <nav key={section} className="nav" aria-label={section}>
              <div className="nav-section">{section}</div>
              {items
                .filter((i) => i.section === section)
                .map(({ to, label, icon: Icon, overdueBadge }) => (
                  <NavLink key={to} to={to} className="nav__link" onMouseEnter={() => prefetchPage(to)} onFocus={() => prefetchPage(to)}>
                    {({ isActive }) => (
                      <>
                        {isActive ? <m.span layoutId="nav-pill" className="nav__pill" transition={{ type: 'spring', stiffness: 480, damping: 38 }} /> : null}
                        <Icon size={17} aria-hidden />
                        <span>{label}</span>
                        {overdueBadge && overdue > 0 ? (
                          <m.span
                            key={overdue}
                            className="nav__count"
                            title={`${overdue} tâche(s) en retard`}
                            initial={{ scale: 0.6, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            transition={{ type: 'spring', stiffness: 500, damping: 20 }}
                          >
                            {overdue}
                            <span className="sr-only"> tâche(s) en retard</span>
                          </m.span>
                        ) : null}
                      </>
                    )}
                  </NavLink>
                ))}
            </nav>
          ))}
          <div className="sidebar__footer">
            <div className="user-chip">
              <span className="avatar" aria-hidden>
                {initials(user)}
              </span>
              <div className="user-chip__text">
                <div className="user-chip__name" title={fullName(user)}>{fullName(user)}</div>
                <div className="user-chip__role">{ROLE_LABELS[user.role]}</div>
              </div>
              <SettingsMenu />
              <Button variant="ghost" icon size="sm" onClick={doLogout} loading={leaving} aria-label="Se déconnecter" title="Se déconnecter">
                {!leaving ? <LogOut size={16} /> : null}
              </Button>
            </div>
          </div>
        </aside>

        <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
        <main className="main" id="contenu" tabIndex={-1}>
          <m.div
            key={location.pathname}
            className="page"
            initial={{ y: 12 }}
            animate={{ y: 0 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          >
            <Suspense fallback={<PageFallback />}>
              <Outlet />
            </Suspense>
          </m.div>
        </main>
      </div>
    </>
  );
}
