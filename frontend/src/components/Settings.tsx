/** Bouton « Réglages » (roue dentée) et son panneau : choix de l'apparence (clair, sombre, auto). */
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { Check, Monitor, Moon, Settings as SettingsIcon, Sun } from 'lucide-react';

export type Theme = 'system' | 'light' | 'dark';

function readTheme(): Theme {
  const t = localStorage.getItem('gp-theme');
  return t === 'light' || t === 'dark' ? t : 'system';
}

/** Applique le thème avec un fondu des couleurs (sauf si l'utilisateur réduit les animations). */
function applyTheme(theme: Theme, animate: boolean) {
  const root = document.documentElement;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (animate && !reduce) {
    root.classList.add('theme-anim');
    window.setTimeout(() => root.classList.remove('theme-anim'), 450);
  }
  if (theme === 'system') {
    delete root.dataset.theme;
    localStorage.removeItem('gp-theme');
  } else {
    root.dataset.theme = theme;
    localStorage.setItem('gp-theme', theme);
  }
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setThemeState] = useState<Theme>(readTheme);
  const first = useRef(true);
  useEffect(() => {
    applyTheme(theme, !first.current);
    first.current = false;
  }, [theme]);
  return [theme, setThemeState];
}

const OPTIONS: { value: Theme; label: string; hint: string; Icon: typeof Sun }[] = [
  { value: 'light', label: 'Clair', hint: 'Fond rose poudré', Icon: Sun },
  { value: 'dark', label: 'Sombre', hint: 'Fond prune, reposant le soir', Icon: Moon },
  { value: 'system', label: 'Automatique', hint: 'Suit le réglage de l’ordinateur', Icon: Monitor },
];

export function SettingsMenu({ placement = 'up' }: { placement?: 'up' | 'down' }) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useTheme();
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const [pos, setPos] = useState<CSSProperties>({});

  // Le panneau est rendu dans <body> (pour ne pas être rogné par la barre latérale) et placé près du bouton.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = buttonRef.current?.getBoundingClientRect();
      if (!r) return;
      const width = 290;
      const left = Math.max(12, Math.min(window.innerWidth - width - 12, r.left + r.width / 2 - width / 2));
      setPos(placement === 'up' ? { left, bottom: window.innerHeight - r.top + 12 } : { left, top: r.bottom + 10 });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open, placement]);

  useEffect(() => {
    if (!open) return;
    // Focus sur l'option active à l'ouverture.
    panelRef.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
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

  /** Flèches haut/bas pour parcourir les options (motif radiogroup). */
  const onOptionKey = (e: React.KeyboardEvent, index: number) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const next = (index + (e.key === 'ArrowDown' ? 1 : OPTIONS.length - 1)) % OPTIONS.length;
    setTheme(OPTIONS[next]!.value);
    panelRef.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <div className="settings" ref={wrapRef}>
      <m.button
        ref={buttonRef}
        type="button"
        className="btn btn--ghost btn--icon btn--sm settings__trigger"
        aria-label="Réglages"
        title="Réglages"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        animate={{ rotate: open ? 90 : 0 }}
        transition={{ type: 'spring', stiffness: 260, damping: 18 }}
      >
        <SettingsIcon size={16} aria-hidden />
      </m.button>
      {createPortal(
      <AnimatePresence>
        {open ? (
          <m.div
            ref={panelRef}
            className={`settings__panel settings__panel--${placement}`}
            role="dialog"
            aria-labelledby={titleId}
            style={pos}
            initial={{ opacity: 0, y: placement === 'up' ? 10 : -10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: placement === 'up' ? 8 : -8, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
          >
            <div className="settings__title" id={titleId}>
              Réglages
            </div>
            <div className="settings__section">Apparence</div>
            <div role="radiogroup" aria-label="Apparence" className="settings__options">
              {OPTIONS.map(({ value, label, hint, Icon }, i) => {
                const active = theme === value;
                return (
                  <button
                    key={value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    tabIndex={active ? 0 : -1}
                    className="settings__option"
                    onClick={() => setTheme(value)}
                    onKeyDown={(e) => onOptionKey(e, i)}
                  >
                    {active ? <m.span layoutId="settings-active" className="settings__option-bg" transition={{ type: 'spring', stiffness: 500, damping: 38 }} /> : null}
                    <span className={`settings__swatch settings__swatch--${value}`} aria-hidden>
                      <Icon size={15} />
                    </span>
                    <span className="settings__text">
                      <span className="settings__label">{label}</span>
                      <span className="settings__hint">{hint}</span>
                    </span>
                    {active ? <Check size={16} className="settings__check" aria-hidden /> : null}
                  </button>
                );
              })}
            </div>
          </m.div>
        ) : null}
      </AnimatePresence>,
      document.body,
      )}
    </div>
  );
}
