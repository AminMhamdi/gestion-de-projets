/**
 * Recherche et filtrage des tâches (EF-13, EF-14) : titre, projet, statut,
 * priorité, membre, date limite, retard. Les filtres sont dans l'URL :
 * on peut partager ou recharger la page sans les perdre.
 */
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlarmClock, CalendarClock, CheckCircle2, Circle, Download, KanbanSquare, List, Loader, Plus, RotateCcw, Search } from 'lucide-react';
import { TASK_PRIORITIES, TASK_STATUSES } from '@gp/shared';
import { tasksExportUrl, useEmployees, useMyTasksSummary, useProjects, useTasks, type TaskQuery } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { Skeleton } from '../components/Feedback';
import { KanbanBoard } from '../components/KanbanBoard';
import { CountUp, HoverCard } from '../components/Motion';
import { SavedFilters } from '../components/SavedFilters';
import { TaskList, type SortField } from '../components/TaskList';
import { Button, PageHeader } from '../components/ui';
import { TaskFormModal } from '../forms/TaskForm';
import { fullName, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from '../lib/format';
import { useDebounced } from '../lib/useDebounced';

const FILTER_KEYS = ['q', 'projectId', 'statut', 'priorite', 'assigneeId', 'dateFrom', 'dateTo', 'overdue', 'dueSoon'] as const;

/** Nombre maximal de cartes chargées en vue Kanban. */
const KANBAN_LIMIT = 100;

function MySummary() {
  const s = useMyTasksSummary();
  const items = [
    { label: 'Non commencées', value: s.data?.nonCommencees, icon: <Circle size={17} />, grad: 'grad-grey' },
    { label: 'En cours', value: s.data?.enCours, icon: <Loader size={17} />, grad: 'grad-blue' },
    { label: 'Terminées', value: s.data?.terminees, icon: <CheckCircle2 size={17} />, grad: 'grad-emerald' },
    { label: 'Échéance proche', value: s.data?.echeanceProche, icon: <CalendarClock size={17} />, grad: 'grad-orange' },
    { label: 'En retard', value: s.data?.enRetard, icon: <AlarmClock size={17} />, grad: 'grad-red' },
  ];
  return (
    <div className="grid grid--stats" style={{ marginBottom: 16 }}>
      {items.map((i) => (
        <HoverCard key={i.label} className="glass stat">
          <div className="stat__top">
            <div className="stat__label">{i.label}</div>
            <span className={`stat__icon ${i.grad}`} aria-hidden>
              {i.icon}
            </span>
          </div>
          <div className="stat__value">{i.value === undefined ? <Skeleton height={32} width={48} /> : <CountUp value={i.value} />}</div>
        </HoverCard>
      ))}
    </div>
  );
}

export function TasksPage() {
  const { user } = useAuth();
  const isEmployee = user?.role === 'EMPLOYE';
  const isChef = user?.role === 'CHEF_PROJET';
  const [params, setParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState(params.get('q') ?? '');
  const debouncedSearch = useDebounced(search.trim());

  const projects = useProjects();
  const employees = useEmployees(!isEmployee);

  const get = (k: string) => params.get(k) ?? '';
  const update = (changes: Record<string, string | undefined>, resetPage = true) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (resetPage) next.delete('page');
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if (debouncedSearch !== (params.get('q') ?? '')) update({ q: debouncedSearch || undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  const dateFrom = get('dateFrom');
  const dateTo = get('dateTo');
  const dateRangeError = dateFrom && dateTo && dateFrom > dateTo ? 'La date « du » doit précéder la date « au ».' : null;

  const query: TaskQuery = {
    ...Object.fromEntries(FILTER_KEYS.map((k) => [k, get(k) || undefined])),
    sort: get('sort') || 'dateLimite',
    order: get('order') || 'asc',
    page: Number(get('page')) || 1,
    pageSize: 20,
  };
  const kanban = get('vue') === 'kanban';
  const tasks = useTasks(kanban ? { ...query, page: 1, pageSize: KANBAN_LIMIT } : query, !dateRangeError);
  const activeFilters = FILTER_KEYS.filter((k) => get(k)).length;

  const onSort = (field: SortField) => {
    const order = query.sort === field && query.order === 'asc' ? 'desc' : 'asc';
    update({ sort: field, order }, false);
  };

  return (
    <>
      <PageHeader
        title={isEmployee ? 'Mes tâches' : 'Tâches'}
        subtitle={
          isEmployee
            ? 'Les tâches qui vous sont assignées. Mettez à jour leur statut au fil de votre travail.'
            : isChef
              ? 'Toutes les tâches de vos projets.'
              : 'Toutes les tâches de tous les projets (lecture seule).'
        }
        actions={
          <>
            <div className="segmented" role="group" aria-label="Affichage">
              <button type="button" aria-pressed={!kanban} onClick={() => update({ vue: undefined }, false)}>
                <List size={14} aria-hidden /> Liste
              </button>
              <button type="button" aria-pressed={kanban} onClick={() => update({ vue: 'kanban' }, false)}>
                <KanbanSquare size={14} aria-hidden /> Kanban
              </button>
            </div>
            <a
              className={`btn ${dateRangeError ? 'is-disabled' : ''}`}
              href={dateRangeError ? undefined : tasksExportUrl(query)}
              aria-disabled={!!dateRangeError}
              download
              title={dateRangeError ? 'Corrigez la plage de dates avant d’exporter.' : 'Télécharger la liste filtrée (Excel, CSV)'}
            >
              <Download size={15} aria-hidden /> Exporter
            </a>
            {isChef ? (
              <Button variant="primary" onClick={() => setCreating(true)}>
                <Plus size={16} aria-hidden /> Nouvelle tâche
              </Button>
            ) : null}
          </>
        }
      />

      {isEmployee ? <MySummary /> : null}

      <section className="glass filters" aria-label="Recherche et filtres">
        <div className="field">
          <label className="field__label" htmlFor="f-q">
            Rechercher
          </label>
          <div className="input-icon">
            <Search size={16} aria-hidden />
            <input
              id="f-q"
              className="input"
              type="search"
              placeholder="Titre de la tâche…"
              value={search}
              maxLength={100}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="field">
          <label className="field__label" htmlFor="f-project">
            Projet
          </label>
          <select id="f-project" className="select" value={get('projectId')} onChange={(e) => update({ projectId: e.target.value })}>
            <option value="">Tous</option>
            {(projects.data ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.nom}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field__label" htmlFor="f-statut">
            Statut
          </label>
          <select id="f-statut" className="select" value={get('statut')} onChange={(e) => update({ statut: e.target.value })}>
            <option value="">Tous</option>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TASK_STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label className="field__label" htmlFor="f-prio">
            Priorité
          </label>
          <select id="f-prio" className="select" value={get('priorite')} onChange={(e) => update({ priorite: e.target.value })}>
            <option value="">Toutes</option>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {TASK_PRIORITY_LABELS[p]}
              </option>
            ))}
          </select>
        </div>
        {!isEmployee ? (
          <div className="field">
            <label className="field__label" htmlFor="f-member">
              Membre
            </label>
            <select id="f-member" className="select" value={get('assigneeId')} onChange={(e) => update({ assigneeId: e.target.value })}>
              <option value="">Tous</option>
              <option value="none">Non assignées</option>
              {(employees.data ?? []).map((e) => (
                <option key={e.id} value={e.id}>
                  {fullName(e)}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div />
        )}
        <div className="filters__row2">
          <div className="field">
            <label className="field__label" htmlFor="f-from">
              Date limite du
            </label>
            <input id="f-from" className="input" type="date" value={dateFrom} max={dateTo || undefined} onChange={(e) => update({ dateFrom: e.target.value })} />
          </div>
          <div className="field">
            <label className="field__label" htmlFor="f-to">
              au
            </label>
            <input
              id="f-to"
              className="input"
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              aria-invalid={!!dateRangeError}
              onChange={(e) => update({ dateTo: e.target.value })}
            />
          </div>
          {/* « En retard » et « Échéance proche » s'excluent : cocher l'un décoche l'autre. */}
          <label className="check">
            <input
              type="checkbox"
              checked={get('overdue') === 'true'}
              onChange={(e) => update({ overdue: e.target.checked ? 'true' : undefined, dueSoon: undefined })}
            />
            En retard uniquement
          </label>
          <label className="check" title="Non terminées, à rendre aujourd’hui ou dans les 2 prochains jours">
            <input
              type="checkbox"
              checked={get('dueSoon') === 'true'}
              onChange={(e) => update({ dueSoon: e.target.checked ? 'true' : undefined, overdue: undefined })}
            />
            Échéance proche
          </label>
          <span style={{ flex: 1 }} />
          {dateRangeError ? (
            <span className="field__error" role="alert">
              {dateRangeError}
            </span>
          ) : null}
          <Button
            variant="ghost"
            disabled={activeFilters === 0 && !search}
            onClick={() => {
              setSearch('');
              const next = new URLSearchParams();
              if (params.get('sort')) next.set('sort', params.get('sort')!);
              if (params.get('order')) next.set('order', params.get('order')!);
              if (params.get('vue')) next.set('vue', params.get('vue')!);
              setParams(next, { replace: true });
            }}
          >
            <RotateCcw size={15} aria-hidden /> Réinitialiser
            {activeFilters ? ` (${activeFilters})` : ''}
          </Button>
        </div>
      </section>

      {user ? (
        <SavedFilters
          userId={user.id}
          currentQuery={params.toString()}
          allowedKeys={FILTER_KEYS}
          onApply={(q) => {
            const next = new URLSearchParams(q);
            for (const k of ['sort', 'order', 'vue']) if (params.get(k)) next.set(k, params.get(k)!);
            setSearch(next.get('q') ?? '');
            setParams(next, { replace: true });
          }}
        />
      ) : null}

      {kanban ? (
        <section aria-label="Tableau Kanban" aria-live="polite">
          {dateRangeError ? null : tasks.isPending ? (
            <div className="glass">
              <Skeleton height={220} />
            </div>
          ) : tasks.isError ? (
            <div className="glass">
              <TaskList data={undefined} isPending={false} isError error={tasks.error} refetch={() => tasks.refetch()} empty={{ title: '' }} />
            </div>
          ) : (
            <>
              {tasks.data.total > KANBAN_LIMIT ? (
                <p className="small muted" style={{ margin: '0 4px 10px' }}>
                  Affichage des {KANBAN_LIMIT} premières tâches sur {tasks.data.total}. Affinez les filtres pour voir les autres, ou passez en vue Liste.
                </p>
              ) : null}
              <KanbanBoard tasks={tasks.data.items} />
            </>
          )}
        </section>
      ) : (
      <section className="glass" aria-label="Résultats" aria-live="polite">
        {tasks.data && !dateRangeError ? (
          <div className="small muted" style={{ padding: '14px 16px 0' }}>
            {tasks.data.total} tâche{tasks.data.total > 1 ? 's' : ''}
            {tasks.isFetching ? ' · mise à jour…' : ''}
          </div>
        ) : null}
        <TaskList
          data={dateRangeError ? undefined : tasks.data}
          isPending={tasks.isPending}
          isError={tasks.isError}
          error={tasks.error}
          refetch={() => tasks.refetch()}
          sort={{ field: query.sort!, order: query.order as 'asc' | 'desc', onChange: onSort }}
          onPage={(page) => update({ page: String(page) }, false)}
          empty={
            activeFilters > 0
              ? { title: 'Aucune tâche ne correspond', text: 'Modifiez ou réinitialisez les filtres pour élargir la recherche.' }
              : isEmployee
                ? { title: 'Aucune tâche assignée', text: 'Les tâches que votre chef de projet vous assigne apparaîtront ici.' }
                : isChef
                  ? {
                      title: 'Aucune tâche',
                      text: 'Créez une première tâche dans l’un de vos projets.',
                      action: (
                        <Button variant="primary" onClick={() => setCreating(true)}>
                          <Plus size={17} aria-hidden /> Nouvelle tâche
                        </Button>
                      ),
                    }
                  : { title: 'Aucune tâche', text: 'Aucune tâche n’a encore été créée par les chefs de projet.' }
          }
        />
      </section>
      )}

      {creating ? <TaskFormModal defaultProjectId={get('projectId') || undefined} onClose={() => setCreating(false)} /> : null}
    </>
  );
}
