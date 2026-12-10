/** Fenêtre modale accessible (focus piégé, Échap, retour du focus) et confirmation. */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import { Button } from './ui';

interface ModalProps {
  title: string;
  description?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  wide?: boolean;
  /** Empêche la fermeture pendant un envoi. */
  busy?: boolean;
  /** Formulaire modifié : demander confirmation avant de fermer sans enregistrer. */
  dirty?: boolean;
}

/** Fermeture « protégée » : utilisée par le bouton Annuler des formulaires. */
const ModalCloseContext = createContext<() => void>(() => undefined);
export const useModalClose = () => useContext(ModalCloseContext);

/** Bouton Annuler qui passe par la protection « modifications non enregistrées ». */
export function ModalCancelButton({ disabled, children = 'Annuler' }: { disabled?: boolean; children?: ReactNode }) {
  const requestClose = useModalClose();
  return (
    <Button onClick={requestClose} disabled={disabled}>
      {children}
    </Button>
  );
}

export function Modal({ title, description, onClose: rawClose, children, wide, busy, dirty }: ModalProps) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useRef(`modal-${Math.random().toString(36).slice(2)}`).current;
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const onClose = useCallback(() => {
    if (busy) return;
    if (dirty) setConfirmDiscard(true);
    else rawClose();
  }, [busy, dirty, rawClose]);

  // Références stables : l'effet ne s'exécute qu'à l'ouverture, sans voler le focus pendant la saisie.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const guardRef = useRef(confirmDiscard);
  guardRef.current = confirmDiscard;

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const node = ref.current;
    const focusables = () =>
      Array.from(node?.querySelectorAll<HTMLElement>('input, select, textarea, button, a[href], [tabindex]:not([tabindex="-1"])') ?? []).filter(
        (el) => !el.hasAttribute('disabled') && !el.closest('[hidden]'),
      );
    (focusables().find((el) => el.matches('input:not([readonly]), select, textarea')) ?? focusables()[0])?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (guardRef.current) setConfirmDiscard(false);
        else closeRef.current();
      }
      if (e.key === 'Tab') {
        const els = focusables();
        if (els.length === 0) return;
        const first = els[0]!;
        const last = els[els.length - 1]!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className={`modal ${wide ? 'modal--wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="modal__head">
          <div>
            <h2 className="modal__title" id={titleId}>
              {title}
            </h2>
            {description ? <p className="modal__desc">{description}</p> : null}
          </div>
          <Button variant="ghost" icon size="sm" onClick={onClose} disabled={busy} aria-label="Fermer">
            <X size={18} />
          </Button>
        </div>
        <ModalCloseContext.Provider value={onClose}>
          {confirmDiscard ? (
            <div className="discard-guard" role="alertdialog" aria-label="Modifications non enregistrées">
              <div className="alert tone-warning">
                <AlertTriangle size={18} style={{ flex: 'none', marginTop: 1 }} aria-hidden />
                <div>
                  <strong>Modifications non enregistrées.</strong> Si vous fermez maintenant, vos saisies seront perdues. Continuez la saisie
                  puis cliquez sur le bouton d’enregistrement, ou abandonnez les modifications.
                </div>
              </div>
              <div className="form-actions">
                <Button variant="danger" onClick={rawClose}>
                  Abandonner les modifications
                </Button>
                <Button variant="primary" onClick={() => setConfirmDiscard(false)} autoFocus>
                  Continuer la saisie
                </Button>
              </div>
            </div>
          ) : null}
          <div hidden={confirmDiscard}>{children}</div>
        </ModalCloseContext.Provider>
      </div>
    </div>,
    document.body,
  );
}

interface ConfirmProps {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** Si renseigné, l'utilisateur doit retaper ce texte pour confirmer (opérations irréversibles). */
  typeToConfirm?: string;
  onConfirm: () => Promise<unknown> | void;
  onClose: () => void;
}

export function ConfirmDialog({ title, message, confirmLabel, danger, typeToConfirm, onConfirm, onClose }: ConfirmProps) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const matches = !typeToConfirm || typed.trim().toLowerCase() === typeToConfirm.trim().toLowerCase();
  const confirm = async () => {
    if (!matches || busy) return;
    setBusy(true);
    try {
      await onConfirm();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={title} onClose={onClose} busy={busy}>
      <div className="stack">
        {danger ? (
          <div className="alert tone-danger">
            <AlertTriangle size={18} style={{ flex: 'none', marginTop: 1 }} aria-hidden />
            <div>Cette action est définitive et ne peut pas être annulée.</div>
          </div>
        ) : null}
        <div className="small">{message}</div>
        {typeToConfirm ? (
          <div className="field">
            <label className="field__label" htmlFor="confirm-text">
              Pour confirmer, saisissez « {typeToConfirm} »
            </label>
            <input id="confirm-text" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </div>
        ) : null}
        <div className="form-actions">
          <Button onClick={onClose} disabled={busy}>
            Annuler
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={confirm} disabled={!matches} loading={busy}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
