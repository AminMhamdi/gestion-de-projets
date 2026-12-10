import { useEffect, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { Bookmark, BookmarkPlus, X } from 'lucide-react';
import { useToast } from './Feedback';
import { Modal } from './Modal';
import { Button } from './ui';

export interface SavedFilter {
  name: string;
  query: string;
}

const MAX_FILTERS = 10;
const MAX_NAME = 40;

// « taches » garde l'ancienne clé pour ne pas perdre les filtres déjà enregistrés
function storageKey(userId: string, scope: string) {
  return scope === 'taches' ? `gp-filtres:${userId}` : `gp-filtres:${scope}:${userId}`;
}

function load(userId: string, scope: string): SavedFilter[] {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(userId, scope)) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((f): f is SavedFilter => typeof f?.name === 'string' && typeof f?.query === 'string')
      .slice(0, MAX_FILTERS);
  } catch {
    return [];
  }
}

// on ne rejoue que des paramètres de filtre connus
export function sanitizeQuery(query: string, allowed: readonly string[]): string {
  const src = new URLSearchParams(query);
  const out = new URLSearchParams();
  for (const k of allowed) {
    const v = src.get(k);
    if (v) out.set(k, v.slice(0, 200));
  }
  return out.toString();
}

export function SavedFilters({ userId, scope = 'taches', currentQuery, allowedKeys, onApply }: {
  userId: string;
  scope?: string;
  currentQuery: string;
  allowedKeys: readonly string[];
  onApply: (query: string) => void;
}) {
  const toast = useToast();
  const [filters, setFilters] = useState<SavedFilter[]>(() => load(userId, scope));
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    localStorage.setItem(storageKey(userId, scope), JSON.stringify(filters));
  }, [filters, userId, scope]);

  const current = sanitizeQuery(currentQuery, allowedKeys);
  const existing = filters.find((f) => f.query === current);

  const validate = (value: string): string | null => {
    const v = value.trim().replace(/\s+/g, ' ');
    if (!v) return 'Donnez un nom à ce filtre, par exemple « Mes urgences ».';
    if (v.length > MAX_NAME) return `Le nom ne doit pas dépasser ${MAX_NAME} caractères.`;
    if (filters.some((f) => f.name.toLowerCase() === v.toLowerCase())) return 'Un filtre porte déjà ce nom : choisissez-en un autre.';
    return null;
  };

  const save = () => {
    const err = validate(name);
    if (err) {
      setError(err);
      return;
    }
    const clean = name.trim().replace(/\s+/g, ' ');
    setFilters((f) => [...f, { name: clean, query: current }]);
    toast.success(`Filtre « ${clean} » enregistré.`);
    setNaming(false);
  };

  const canSave = current !== '' && !existing && filters.length < MAX_FILTERS;
  const saveHint = current === ''
    ? 'Choisissez au moins un filtre avant de l’enregistrer.'
    : existing
      ? `Ces filtres sont déjà enregistrés sous « ${existing.name} ».`
      : filters.length >= MAX_FILTERS
        ? `Vous avez atteint ${MAX_FILTERS} filtres enregistrés : supprimez-en un pour en ajouter.`
        : 'Enregistrer les filtres actuels';

  return (
    <div className="saved-filters" aria-label="Filtres enregistrés">
      <AnimatePresence initial={false}>
        {filters.map((f) => (
          <m.span
            key={f.name}
            layout
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8 }}
            className={`saved-filter ${f.query === current ? 'saved-filter--active' : ''}`}
          >
            <button type="button" className="saved-filter__apply" onClick={() => onApply(sanitizeQuery(f.query, allowedKeys))} aria-pressed={f.query === current}>
              <Bookmark size={13} aria-hidden /> {f.name}
            </button>
            <button
              type="button"
              className="saved-filter__remove"
              aria-label={`Supprimer le filtre enregistré ${f.name}`}
              title="Supprimer ce filtre enregistré"
              onClick={() => {
                setFilters((all) => all.filter((x) => x.name !== f.name));
                toast.success(`Filtre « ${f.name} » supprimé.`);
              }}
            >
              <X size={12} />
            </button>
          </m.span>
        ))}
      </AnimatePresence>
      <span title={saveHint}>
        <Button
          size="sm"
          variant="ghost"
          disabled={!canSave}
          onClick={() => {
            setName('');
            setError(null);
            setNaming(true);
          }}
        >
          <BookmarkPlus size={14} aria-hidden /> Enregistrer ce filtre
        </Button>
      </span>
      {naming ? (
        <Modal title="Enregistrer ce filtre" description="Vous le retrouverez en un clic au-dessus de la liste, sur cet ordinateur." onClose={() => setNaming(false)}>
          <form
            className="stack"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <div className="field">
              <label className="field__label" htmlFor="sf-name">
                Nom du filtre <span aria-hidden className="field__req">*</span>
              </label>
              <input
                id="sf-name"
                className="input"
                value={name}
                maxLength={MAX_NAME + 10}
                aria-invalid={!!error}
                aria-describedby={error ? 'sf-err' : undefined}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(e.target.value.trim() ? validate(e.target.value) : null);
                }}
                placeholder="Ex. : Urgences de la semaine"
              />
              {error ? (
                <span className="field__error" id="sf-err" role="alert">
                  {error}
                </span>
              ) : null}
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <Button type="button" onClick={() => setNaming(false)}>
                Annuler
              </Button>
              <Button type="submit" variant="primary" disabled={!!validate(name)}>
                Enregistrer
              </Button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}
