/** Coque de l'application : fond photo, barre latérale en verre, barre d'onglets mobile. */
import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate, useOutlet } from 'react-router-dom';
import { motion } from 'framer-motion';
import { CheckSquare, FolderKanban, LayoutDashboard, ListChecks, LogOut, Users } from 'lucide-react';
import { useDashboard, useMyTasksSummary } from '../api/hooks';
import type { Role } from '@gp/shared';
import { useAuth } from '../auth/AuthContext';
import { fullName, initials, ROLE_LABELS } from '../lib/format';
import { PageTransition } from './Motion';
import { SettingsMenu } from './SettingsMenu';
import { Button } from './ui';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  roles: Role[];
  section: 'Principal' | 'Pilotage' | 'Administration';
  /** Affiche le nombre de tâches en retard (donnée réelle). */
  overdueBadge?: boolean;
}

const NAV: NavItem[] = [
  { to: '/tableau-de-bord', label: 'Tableau de bord', icon: LayoutDashboard, roles: ['ADMIN', 'CHEF_PROJET'], section: 'Principal' },
  { to: '/mes-taches', label: 'Mes tâches', icon: CheckSquare, roles: ['EMPLOYE'], section: 'Principal', overdueBadge: true },
  { to: '/projets', label: 'Projets', icon: FolderKanban, roles: ['ADMIN', 'CHEF_PROJET', 'EMPLOYE'], section: 'Pilotage' },
  { to: '/taches', label: 'Tâches', icon: ListChecks, roles: ['ADMIN', 'CHEF_PROJET'], section: 'Pilotage', overdueBadge: true },
  { to: '/utilisateurs', label: 'Utilisateurs', icon: Users, roles: ['ADMIN'], section: 'Administration' },
];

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
  const outlet = useOutlet();
  const overdue = useOverdueCount(user?.role ?? 'EMPLOYE');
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
          {sections.map((section) => (
            <nav key={section} className="nav" aria-label={section}>
              <div className="nav-section">{section}</div>
              {items
                .filter((i) => i.section === section)
                .map(({ to, label, icon: Icon, overdueBadge }) => (
                  <NavLink key={to} to={to} className="nav__link">
                    {({ isActive }) => (
                      <>
                        {isActive ? (
                          <motion.span layoutId="nav-active" className="nav__pill" transition={{ type: 'spring', stiffness: 500, damping: 38 }} aria-hidden />
                        ) : null}
                        <Icon size={17} aria-hidden className="nav__icon" />
                        <span>{label}</span>
                        {overdueBadge && overdue > 0 ? (
                          <span className="nav__count" title={`${overdue} tâche(s) en retard`}>
                            {overdue}
                            <span className="sr-only"> tâche(s) en retard</span>
                          </span>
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
                <div className="user-chip__name">{fullName(user)}</div>
                <div className="user-chip__role">{ROLE_LABELS[user.role]}</div>
              </div>
              <SettingsMenu placement="up" />
              <Button variant="ghost" icon size="sm" onClick={doLogout} loading={leaving} aria-label="Se déconnecter" title="Se déconnecter">
                {!leaving ? <LogOut size={16} /> : null}
              </Button>
            </div>
          </div>
        </aside>

        <main className="main" id="contenu" tabIndex={-1}>
          <PageTransition key={location.pathname}>{outlet}</PageTransition>
        </main>
      </div>
    </>
  );
}
