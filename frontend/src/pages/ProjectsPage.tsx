import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CalendarRange, FolderKanban, Plus, RotateCcw, Search, Trash2 } from 'lucide-react';
import { canDeleteProject, type ProjectDTO } from '@gp/shared';
import { HoverCard } from '../components/Motion';
import { gradFor, initialsOf } from '../lib/colors';
import { errorMessage } from '../api/client';
import { projectApi, useMutate, useProjects } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { EmptyState, ErrorState, Skeleton, useToast } from '../components/Feedback';
import { ConfirmDialog } from '../components/Modal';
import { Badge, Button, PageHeader, Progress } from '../components/ui';
import { ProjectFormModal } from '../forms/ProjectForm';
import { formatDate, fullName, plural, PROJECT_STATUS_LABELS, projectStatusTone, todayLocal } from '../lib/format';
import { SavedFilters } from '../components/SavedFilters';
import {
  applyProjectFilters,
  countActive,
  PROGRESS_RANGES,
  PROJECT_FILTER_KEYS,
  SMART_VIEWS,
  SORTS,
  type ProjectFilters,
  type SmartView,
} from '../lib/projectFilters';
import { useDebounced } from '../lib/useDebounced';

// en rouge si la fin est dépassée et que le projet n'est pas terminé
export function ProjectPeriod({ p }: { p: ProjectDTO }) {
  return (
    <span className={`project-period ${p.finDepassee ? 'project-period--late' : ''}`}>
      <CalendarRange size={13} aria-hidden />
      {formatDate(p.dateDebut)} → {formatDate(p.dateFin)}
      {p.finDepassee ? <strong> · fin dépassée</strong> : null}
    </span>
  );
}

export function DeleteProjectMessage({ p }: { p: ProjectDTO }) {
  return (
    <>
      Le projet <strong>« {p.nom} »</strong> sera supprimé définitivement
      {p.totalTaches === 1 ? ', avec sa tâche terminée et son historique' : null}
      {p.totalTaches > 1 ? `, avec ses ${p.totalTaches} tâches terminées et leur historique` : null}.
    </>
  );
}

function ProjectCard({ p, showChef, onDelete }: { p: ProjectDTO; showChef: boolean; onDelete?: (p: ProjectDTO) => void }) {
  const deletable = canDeleteProject(p);
  return (
    <HoverCard className="glass project-card-wrap" style={{ display: 'flex' }}>
      {onDelete ? (
        <Button
          variant="ghost"
          icon
          size="sm"
          className="project-card__delete btn--ghost-danger"
          disabled={!deletable}
          onClick={() => onDelete(p)}
          aria-label={`Supprimer le projet ${p.nom}`}
          title={deletable ? 'Supprimer ce projet' : `Suppression impossible : ${plural(p.totalTaches - p.tachesTerminees, 'tâche non terminée', 'tâches non terminées')}.`}
        >
          <Trash2 size={15} />
        </Button>
      ) : null}
      <Link to={`/projets/${p.id}`} className="project-card" style={{ flex: 1 }} aria-label={`${p.nom}, ${PROJECT_STATUS_LABELS[p.statut]}, ${p.avancement} %`}>
        <div className="project-card__top">
          <span className={`square avatar--lg ${gradFor(p.id)}`} aria-hidden>
            {initialsOf(p.nom)}
          </span>
          <Badge tone={projectStatusTone[p.statut]} dot>
            {PROJECT_STATUS_LABELS[p.statut]}
          </Badge>
        </div>
        <div>
          <h2 className="project-card__name">{p.nom}</h2>
          <ProjectPeriod p={p} />
          <div className="xsmall muted">{showChef ? `Chef : ${fullName(p.chef)}` : p.description ? p.description.slice(0, 60) + (p.description.length > 60 ? '…' : '') : 'Sans description'}</div>
        </div>
        <div className="row small" style={{ justifyContent: 'space-between' }}>
          <span className="muted">Avancement</span>
          <strong className="num">{p.avancement} %</strong>
        </div>
        <Progress value={p.avancement} label={`Avancement de ${p.nom}`} grad={gradFor(p.id)} />
        <div className="project-card__stats" style={{ marginTop: 'auto' }}>
          <div>
            <div className="project-card__stat-value">{p.totalTaches}</div>
            <div className="project-card__stat-label">Tâches</div>
          </div>
          <div>
            <div className="project-card__stat-value">{p.tachesTerminees}</div>
            <div className="project-card__stat-label">Terminées</div>
          </div>
          <div>
            <div className="project-card__stat-value" style={p.tachesEnRetard ? { color: '#fecaca' } : undefined}>
              {p.tachesEnRetard}
            </div>
            <div className="project-card__stat-label">En retard</div>
          </div>
        </div>
      </Link>
    </HoverCard>
  );
}

export function ProjectsPage() {
  const { user } = useAuth();
  const isChef = user?.role === 'CHEF_PROJET';
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get('q') ?? '');
  const q = useDebounced(search.trim());
  const projects = useProjects(q || undefined);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<ProjectDTO | null>(null);
  const remove = useMutate(projectApi.remove);
  const toast = useToast();
  const today = todayLocal();

  const filters: ProjectFilters = Object.fromEntries(PROJECT_FILTER_KEYS.map((k) => [k, params.get(k) ?? ''])) as ProjectFilters;
  const update = (changes: ProjectFilters) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };
  useEffect(() => {
    if (q !== (params.get('q') ?? '')) update({ q });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const all = projects.data ?? [];
  const visible = applyProjectFilters(all, filters, today);
  const late = all.filter((p) => p.tachesEnRetard > 0).length;
  const active = countActive(filters);
  const chefs = [...new Map(all.map((p) => [p.chef.id, p.chef])).values()].sort((a, b) => fullName(a).localeCompare(fullName(b), 'fr'));
  // le compteur de chaque vue tient compte des autres filtres déjà choisis
  const viewCount = (v: SmartView) => applyProjectFilters(all, { ...filters, vue: v }, today).length;
  const dateError = filters.du && filters.au && filters.du > filters.au ? 'La date « du » doit précéder la date « au ».' : null;

  const scope = user?.role === 'ADMIN' ? 'Tous les projets' : isChef ? 'Vos projets' : 'Projets auxquels vous participez';
  const subtitle = projects.data ? `${scope} · ${plural(all.length, 'projet', 'projets')} · ${late} avec des retards` : scope;
  const reset = () => {
    setSearch('');
    const next = new URLSearchParams();
    if (filters.tri) next.set('tri', filters.tri);
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader
        title="Projets"
        subtitle={subtitle}
        actions={
          <>
            <div className="segmented" role="group" aria-label="Filtrer par statut">
              {(['', 'EN_COURS', 'NON_COMMENCE', 'TERMINE'] as const).map((s) => (
                <button key={s || 'all'} aria-pressed={(filters.statut ?? '') === s} onClick={() => update({ statut: s })}>
                  {s ? PROJECT_STATUS_LABELS[s] : 'Tous'}
                </button>
              ))}
            </div>
            {isChef ? (
              <Button variant="primary" onClick={() => setCreating(true)}>
                <Plus size={16} aria-hidden /> Nouveau projet
              </Button>
            ) : null}
          </>
        }
      />

      <section className="glass filters filters--projects" aria-label="Filtres des projets">
        <div className="field">
          <label className="field__label" htmlFor="p-q">
            Recherche
          </label>
          <div className="input-icon">
            <Search size={16} aria-hidden />
            <input id="p-q" className="input" type="search" placeholder="Nom du projet…" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} />
          </div>
        </div>
        {!isChef ? (
          <div className="field">
            <label className="field__label" htmlFor="p-chef">
              Chef de projet
            </label>
            <select id="p-chef" className="select" value={filters.chef ?? ''} onChange={(e) => update({ chef: e.target.value })}>
              <option value="">Tous</option>
              {chefs.map((c) => (
                <option key={c.id} value={c.id}>
                  {fullName(c)}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <div className="field">
          <label className="field__label" htmlFor="p-av">
            Avancement
          </label>
          <select id="p-av" className="select" value={filters.avancement ?? ''} onChange={(e) => update({ avancement: e.target.value })}>
            <option value="">Tous</option>
            {Object.entries(PROGRESS_RANGES).map(([k, r]) => (
              <option key={k} value={k}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field__label" htmlFor="p-du">
            Actif du
          </label>
          <input id="p-du" className="input" type="date" value={filters.du ?? ''} max={filters.au || undefined} onChange={(e) => update({ du: e.target.value })} />
        </div>
        <div className="field">
          <label className="field__label" htmlFor="p-au">
            au
          </label>
          <input id="p-au" className="input" type="date" value={filters.au ?? ''} min={filters.du || undefined} aria-invalid={!!dateError} onChange={(e) => update({ au: e.target.value })} />
        </div>
        <div className="field">
          <label className="field__label" htmlFor="p-tri">
            Trier par
          </label>
          <select id="p-tri" className="select" value={filters.tri || 'nom'} onChange={(e) => update({ tri: e.target.value === 'nom' ? '' : e.target.value })}>
            {Object.entries(SORTS).map(([k, s]) => (
              <option key={k} value={k}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        <div className="filters__row2">
          <div className="smart-views" role="group" aria-label="Vues rapides">
            {(Object.keys(SMART_VIEWS) as SmartView[]).map((v) => {
              const n = projects.data ? viewCount(v) : null;
              const on = filters.vue === v;
              return (
                <button key={v} type="button" className="smart-chip" aria-pressed={on} title={SMART_VIEWS[v].hint} onClick={() => update({ vue: on ? '' : v })}>
                  {SMART_VIEWS[v].label}
                  {n !== null ? <span className="smart-chip__count">{n}</span> : null}
                </button>
              );
            })}
          </div>
          <span style={{ flex: 1 }} />
          {dateError ? (
            <span className="field__error" role="alert">
              {dateError}
            </span>
          ) : null}
          <Button variant="ghost" disabled={active === 0 && !search} onClick={reset}>
            <RotateCcw size={15} aria-hidden /> Réinitialiser{active ? ` (${active})` : ''}
          </Button>
        </div>
      </section>

      {user ? (
        <SavedFilters
          userId={user.id}
          scope="projets"
          currentQuery={params.toString()}
          allowedKeys={PROJECT_FILTER_KEYS}
          onApply={(saved) => {
            const next = new URLSearchParams(saved);
            setSearch(next.get('q') ?? '');
            setParams(next, { replace: true });
          }}
        />
      ) : null}

      {projects.data && active > 0 && !dateError ? (
        <p className="small muted" style={{ margin: '0 4px 12px' }} aria-live="polite">
          {plural(visible.length, 'projet affiché', 'projets affichés')} sur {all.length}
        </p>
      ) : null}

      {projects.isPending ? (
        <div className="grid grid--cards">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="glass card stack">
              <Skeleton height={20} width="70%" />
              <Skeleton height={14} />
              <Skeleton height={6} />
            </div>
          ))}
        </div>
      ) : projects.isError ? (
        <div className="glass">
          <ErrorState message={errorMessage(projects.error)} onRetry={() => projects.refetch()} />
        </div>
      ) : dateError ? null : visible.length === 0 && all.length > 0 && !q ? (
        <div className="glass">
          <EmptyState
            title="Aucun projet ne correspond"
            text="Modifiez ou réinitialisez les filtres pour élargir la recherche."
            action={
              <Button onClick={reset}>
                <RotateCcw size={15} aria-hidden /> Réinitialiser les filtres
              </Button>
            }
          />
        </div>
      ) : visible.length === 0 ? (
        <div className="glass">
          {q ? (
            <EmptyState title="Aucun projet trouvé" text={`Aucun projet ne contient « ${q} ».`} />
          ) : (
            <EmptyState
              icon={<FolderKanban size={26} />}
              title="Aucun projet pour l’instant"
              text={
                isChef
                  ? 'Créez votre premier projet, puis ajoutez-y des tâches.'
                  : user?.role === 'EMPLOYE'
                    ? 'Vous verrez ici les projets dès qu’une tâche vous sera assignée.'
                    : 'Les projets créés par les chefs de projet apparaîtront ici.'
              }
              action={
                isChef ? (
                  <Button variant="primary" onClick={() => setCreating(true)}>
                    <Plus size={17} aria-hidden /> Nouveau projet
                  </Button>
                ) : undefined
              }
            />
          )}
        </div>
      ) : (
        <div className="grid grid--cards">
          {visible.map((p) => (
            <ProjectCard key={p.id} p={p} showChef={!isChef} onDelete={isChef && p.chef.id === user?.id ? setDeleting : undefined} />
          ))}
        </div>
      )}
      {creating ? <ProjectFormModal onClose={() => setCreating(false)} /> : null}
      {deleting ? (
        <ConfirmDialog
          title="Supprimer le projet ?"
          danger
          typeToConfirm={deleting.nom}
          message={<DeleteProjectMessage p={deleting} />}
          confirmLabel="Supprimer le projet"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await remove.mutateAsync(deleting.id);
              toast.success('Projet supprimé.');
            } catch (err) {
              toast.error(errorMessage(err));
            } finally {
              setDeleting(null);
            }
          }}
        />
      ) : null}
    </>
  );
}
