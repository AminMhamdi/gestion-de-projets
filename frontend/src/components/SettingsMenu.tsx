/** Bouton « Paramètres » (roue dentée) et son panneau : thème clair / sombre / auto, animations. */
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Monitor, Moon, Settings, Sparkles, Sun, X } from 'lucide-react';
import { setMotion, setTheme, usePreferences, type Theme } from '../lib/preferences';

const THEMES: { value: Theme; label: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Clair', Icon: Sun },
  { value: 'dark', label: 'Sombre', Icon: Moon },
  { value: 'system', label: 'Auto', Icon: Monitor },
];

const PANEL_WIDTH = 300;

interface Props {
  /** Ouverture du panneau au-dessus (pied de la barre latérale) ou en dessous du bouton. */
  placement?: 'up' | 'down';
}

export function SettingsMenu({ placement = 'up' }: Props) {
  const [open, setOpen] = useState(false);
  const { theme, motion: motionPref } = usePreferences();
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const panelId = useId();
  const titleId = useId();

  // Le panneau est rendu dans <body> (la barre latérale coupe ce qui dépasse) et placé près du bouton.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = buttonRef.current?.getBoundingClientRect();
      if (!r) return;
      const left = Math.min(Math.max(r.left + r.width / 2 - PANEL_WIDTH / 2, 16), window.innerWidth - PANEL_WIDTH - 16);
      setPos(placement === 'up' ? { left, bottom: window.innerHeight - r.top + 10 } : { left, top: r.bottom + 10 });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, placement]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!wrapRef.current?.contains(t) && !panelRef.current?.contains(t)) setOpen(false);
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
  }, [open]);

  const offsetY = placement === 'up' ? 8 : -8;

  return (
    <div className={`settings settings--${placement}`} ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`btn btn--ghost btn--icon btn--sm settings__trigger ${open ? 'is-open' : ''}`}
        aria-label="Paramètres"
        title="Paramètres"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        <Settings size={17} aria-hidden />
      </button>
      {createPortal(
      <AnimatePresence>
        {open ? (
          <motion.div
            ref={panelRef}
            id={panelId}
            className="settings__panel"
            style={{ ...pos, width: PANEL_WIDTH, transformOrigin: placement === 'up' ? 'bottom center' : 'top center' }}
            role="dialog"
            aria-labelledby={titleId}
            initial={{ opacity: 0, y: offsetY, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: offsetY, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          >
            <div className="settings__head">
              <h2 className="settings__title" id={titleId}>
                Paramètres
              </h2>
              <button type="button" className="btn btn--ghost btn--icon btn--sm" aria-label="Fermer les paramètres" onClick={() => setOpen(false)}>
                <X size={15} aria-hidden />
              </button>
            </div>

            <div className="settings__section">
              <div className="settings__label">Apparence</div>
              <div className="theme-picker" role="radiogroup" aria-label="Thème">
                {THEMES.map(({ value, label, Icon }) => (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={theme === value}
                    className="theme-picker__option"
                    onClick={(e) => {
                      const r = e.currentTarget.getBoundingClientRect();
                      setTheme(value, { x: r.left + r.width / 2, y: r.top + r.height / 2 });
                    }}
                  >
                    <span className={`theme-picker__preview theme-picker__preview--${value}`} aria-hidden>
                      <span />
                      <span />
                    </span>
                    <span className="theme-picker__name">
                      <Icon size={13} aria-hidden />
                      {label}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div className="settings__section">
              <div className="settings__label">Interface</div>
              <label className="switch-row">
                <span className="switch-row__text">
                  <Sparkles size={15} aria-hidden />
                  <span>
                    Animations
                    <span className="switch-row__hint">Transitions et effets de mouvement</span>
                  </span>
                </span>
                <input
                  type="checkbox"
                  role="switch"
                  className="switch"
                  checked={motionPref === 'full'}
                  onChange={(e) => setMotion(e.target.checked ? 'full' : 'reduce')}
                />
              </label>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>,
      document.body,
      )}
    </div>
  );
}
