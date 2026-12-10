import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, m as motionEl } from 'framer-motion';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { TASK_PRIORITIES, TASK_STATUSES, type TaskDTO } from '@gp/shared';
import { errorMessage } from '../api/client';
import { useEmployees, useProjects, useTasks } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { ErrorState, Skeleton } from '../components/Feedback';
import { Button, PageHeader } from '../components/ui';
import { fullName, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, todayLocal } from '../lib/format';

const WEEKDAYS = ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'];
const monthFmt = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const LIMIT = 100;

const iso = (d: Date) => d.toISOString().slice(0, 10);

function monthGrid(year: number, month: number): string[] {
  const first = new Date(Date.UTC(year, month, 1));
  const offset = (first.getUTCDay() + 6) % 7; // lundi = 0
  const start = new Date(Date.UTC(year, month, 1 - offset));
  return Array.from({ length: 42 }, (_, i) => iso(new Date(start.getTime() + i * 86_400_000)));
}

function parseMonth(value: string | null): { y: number; m: number } {
  const today = todayLocal();
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? '');
  if (match) {
    const y = Number(match[1]);
    const m = Number(match[2]) - 1;
    if (y >= 1900 && y <= 2999 && m >= 0 && m <= 11) return { y, m };
  }
  return { y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 };
}

function chipClass(t: TaskDTO) {
  if (t.enRetard) return 'cal-chip cal-chip--late';
  if (t.statut === 'TERMINEE') return 'cal-chip cal-chip--done';
  if (t.statut === 'EN_COURS') return 'cal-chip cal-chip--progress';
  return 'cal-chip';
}

export function CalendarPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { y, m } = parseMonth(params.get('mois'));
  const [direction, setDirection] = useState(0);
  const projectId = params.get('projectId') ?? '';
  const statut = params.get('statut') ?? '';
  const priorite = params.get('priorite') ?? '';
  const assigneeId = params.get('assigneeId') ?? '';
  const overdue = params.get('overdue') === 'true';
  const projects = useProjects();
  const isEmployee = user?.role === 'EMPLOYE';
  const employees = useEmployees(!isEmployee);
  const setFilter = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };

  const days = useMemo(() => monthGrid(y, m), [y, m]);
  const tasks = useTasks({
    dateFrom: days[0],
    dateTo: days[41],
    projectId: projectId || undefined,
    statut: statut || undefined,
    priorite: priorite || undefined,
    assigneeId: assigneeId || undefined,
    overdue: overdue ? 'true' : undefined,
    sort: 'dateLimite',
    order: 'asc',
    pageSize: LIMIT,
  });
  const byDay = useMemo(() => {
    const map = new Map<string, TaskDTO[]>();
    for (const t of tasks.data?.items ?? []) map.set(t.dateLimite, [...(map.get(t.dateLimite) ?? []), t]);
    return map;
  }, [tasks.data]);

  const go = (delta: number) => {
    const d = new Date(Date.UTC(y, m + delta, 1));
    setDirection(delta);
    const next = new URLSearchParams(params);
    next.set('mois', iso(d).slice(0, 7));
    setParams(next, { replace: true });
  };
  const goToday = () => {
    const next = new URLSearchParams(params);
    next.delete('mois');
    setDirection(0);
    setParams(next, { replace: true });
  };
  const today = todayLocal();
  const monthKey = `${y}-${m}`;
  const title = monthFmt.format(new Date(Date.UTC(y, m, 1)));

  return (
    <>
      <PageHeader
        title="Calendrier"
        subtitle={user?.role === 'EMPLOYE' ? 'Les dates limites de vos tâches.' : 'Les dates limites des tâches de votre périmètre.'}
        actions={
          <div className="row cal-filters">
            <select className="select" aria-label="Filtrer par projet" value={projectId} style={{ minWidth: 200 }} onChange={(e) => setFilter('projectId', e.target.value)}>
              <option value="">Tous les projets</option>
              {(projects.data ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nom}
                </option>
              ))}
            </select>
            <select className="select" aria-label="Filtrer par statut" value={statut} onChange={(e) => setFilter('statut', e.target.value)}>
              <option value="">Tous les statuts</option>
              {TASK_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {TASK_STATUS_LABELS[st]}
                </option>
              ))}
            </select>
            <select className="select" aria-label="Filtrer par priorité" value={priorite} onChange={(e) => setFilter('priorite', e.target.value)}>
              <option value="">Toutes priorités</option>
              {TASK_PRIORITIES.map((pr) => (
                <option key={pr} value={pr}>
                  {TASK_PRIORITY_LABELS[pr]}
                </option>
              ))}
            </select>
            {!isEmployee ? (
              <select className="select" aria-label="Filtrer par membre" value={assigneeId} onChange={(e) => setFilter('assigneeId', e.target.value)}>
                <option value="">Tous les membres</option>
                <option value="none">Non assignées</option>
                {(employees.data ?? []).map((e) => (
                  <option key={e.id} value={e.id}>
                    {fullName(e)}
                  </option>
                ))}
              </select>
            ) : null}
            <label className="check">
              <input type="checkbox" checked={overdue} onChange={(e) => setFilter('overdue', e.target.checked ? 'true' : '')} />
              En retard
            </label>
          </div>
        }
      />
      <section className="glass card calendar" aria-label={`Calendrier de ${title}`}>
        <div className="calendar__bar">
          <Button variant="ghost" icon size="sm" onClick={() => go(-1)} aria-label="Mois précédent">
            <ChevronLeft size={18} />
          </Button>
          <h2 className="calendar__title" aria-live="polite">
            {title}
          </h2>
          <Button variant="ghost" icon size="sm" onClick={() => go(1)} aria-label="Mois suivant">
            <ChevronRight size={18} />
          </Button>
          <span style={{ flex: 1 }} />
          {tasks.isFetching ? <span className="xsmall muted">Mise à jour…</span> : null}
          <Button size="sm" onClick={goToday}>
            Aujourd’hui
          </Button>
        </div>
        {tasks.data && tasks.data.total > LIMIT ? (
          <p className="small muted" style={{ margin: '0 0 8px' }}>
            {LIMIT} tâches affichées sur {tasks.data.total} ce mois-ci. Filtrez par projet pour tout voir.
          </p>
        ) : null}
        <div className="calendar__weekdays" aria-hidden>
          {WEEKDAYS.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        {tasks.isError ? (
          <ErrorState message={errorMessage(tasks.error)} onRetry={() => tasks.refetch()} />
        ) : (
          <div className="calendar__viewport">
            <AnimatePresence mode="popLayout" initial={false} custom={direction}>
              <motionEl.div
                key={monthKey}
                className="calendar__grid"
                custom={direction}
                initial={{ opacity: 0, x: direction * 40 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: direction * -40 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              >
                {days.map((d) => {
                  const list = byDay.get(d) ?? [];
                  const outside = Number(d.slice(5, 7)) - 1 !== m;
                  return (
                    <div key={d} className={`calendar__day ${outside ? 'is-outside' : ''} ${d === today ? 'is-today' : ''}`}>
                      <span className="calendar__num">{Number(d.slice(8))}</span>
                      {tasks.isPending ? (
                        <Skeleton height={14} />
                      ) : (
                        <ul className="calendar__list">
                          {list.slice(0, 3).map((t) => (
                            <li key={t.id}>
                              <button
                                type="button"
                                className={chipClass(t)}
                                title={`${t.titre} · ${t.projectNom} · ${TASK_STATUS_LABELS[t.statut]}${t.enRetard ? ' · en retard' : ''}`}
                                onClick={() => navigate(`/projets/${t.projectId}`)}
                              >
                                {t.titre}
                              </button>
                            </li>
                          ))}
                          {list.length > 3 ? (
                            <li>
                              <button
                                type="button"
                                className="cal-more"
                                onClick={() => navigate(`/${user?.role === 'EMPLOYE' ? 'mes-taches' : 'taches'}?dateFrom=${d}&dateTo=${d}`)}
                              >
                                + {list.length - 3} autre{list.length - 3 > 1 ? 's' : ''}
                              </button>
                            </li>
                          ) : null}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </motionEl.div>
            </AnimatePresence>
          </div>
        )}
        <div className="legend calendar__legend">
          <span>
            <i className="cal-dot" /> Non commencée
          </span>
          <span>
            <i className="cal-dot cal-dot--progress" /> En cours
          </span>
          <span>
            <i className="cal-dot cal-dot--done" /> Terminée
          </span>
          <span>
            <i className="cal-dot cal-dot--late" /> En retard
          </span>
        </div>
      </section>
    </>
  );
}
