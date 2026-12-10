/**
 * Préférences d'affichage (thème, animations) gardées dans le navigateur.
 * Petit magasin partagé : tous les composants qui les lisent se mettent à jour ensemble.
 */
import { useSyncExternalStore } from 'react';

export type Theme = 'system' | 'light' | 'dark';
export type MotionPref = 'full' | 'reduce';

interface Prefs {
  theme: Theme;
  motion: MotionPref;
}

const THEME_KEY = 'gp-theme';
const MOTION_KEY = 'gp-motion';

function read(): Prefs {
  let theme: Theme = 'system';
  let motion: MotionPref = 'full';
  try {
    const t = localStorage.getItem(THEME_KEY);
    if (t === 'light' || t === 'dark') theme = t;
    if (localStorage.getItem(MOTION_KEY) === 'reduce') motion = 'reduce';
  } catch {
    /* stockage indisponible : valeurs par défaut */
  }
  return { theme, motion };
}

let state: Prefs = read();
const listeners = new Set<() => void>();

function apply() {
  const root = document.documentElement;
  if (state.theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = state.theme;
  if (state.motion === 'reduce') root.dataset.motion = 'reduce';
  else delete root.dataset.motion;
  try {
    if (state.theme === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, state.theme);
    if (state.motion === 'reduce') localStorage.setItem(MOTION_KEY, 'reduce');
    else localStorage.removeItem(MOTION_KEY);
  } catch {
    /* ignoré */
  }
}

function set(patch: Partial<Prefs>) {
  state = { ...state, ...patch };
  apply();
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function usePreferences(): Prefs {
  return useSyncExternalStore(subscribe, () => state);
}

function systemReducesMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Change le thème. Si le navigateur le permet, le nouveau thème se dévoile
 * en cercle à partir du point cliqué (API View Transitions) ; sinon fondu des couleurs.
 */
export function setTheme(theme: Theme, origin?: { x: number; y: number }) {
  if (theme === state.theme) return;
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
  const animate = state.motion === 'full' && !systemReducesMotion();
  if (!animate || !doc.startViewTransition) {
    const root = document.documentElement;
    if (animate) {
      root.classList.add('theme-fade');
      window.setTimeout(() => root.classList.remove('theme-fade'), 450);
    }
    set({ theme });
    return;
  }
  const x = origin?.x ?? window.innerWidth / 2;
  const y = origin?.y ?? window.innerHeight / 2;
  const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
  const transition = doc.startViewTransition(() => set({ theme }));
  transition.ready
    .then(() => {
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 520, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', pseudoElement: '::view-transition-new(root)' },
      );
    })
    .catch(() => {
      /* transition interrompue : le thème est déjà appliqué */
    });
}

export function setMotion(motion: MotionPref) {
  set({ motion });
}
