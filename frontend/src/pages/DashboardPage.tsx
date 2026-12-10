/** Tableau de bord (§5) : indicateurs et graphiques, global (admin) ou par chef. */
import { Link, useNavigate } from 'react-router-dom';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import { AlarmClock, CalendarClock, CheckCircle2, ChevronRight, CircleDashed, FolderKanban, Loader, Plus, Printer, Users } from 'lucide-react';
import { useState } from 'react';
import type { DashboardDTO } from '@gp/shared';
import { errorMessage } from '../api/client';
import { useDashboard } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { EmptyState, ErrorState, Skeleton } from '../components/Feedback';
import { CountUp, FadeIn, HoverCard } from '../components/Motion';
import { Button, PageHeader, Progress } from '../components/ui';
import { ProjectFormModal } from '../forms/ProjectForm';
import { gradFor, initialsOf } from '../lib/colors';
import { fullName, initials, plural, PROJECT_STATUS_LABELS, TASK_PRIORITY_LABELS } from '../lib/format';

const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

interface StatProps {
  label: string;
  value: number;
  icon: React.ReactNode;
  grad: string;
  meta: React.ReactNode;
  metaTone?: 'good' | 'danger' | 'muted';
  to: string;
}

function Stat({ label, value, icon, grad, meta, metaTone = 'good', to }: StatProps) {
  const navigate = useNavigate();
  return (
    <HoverCard
      className="glass stat"
      role="link"
      tabIndex={0}
      aria-label={`${label} : ${value}. Voir le détail`}
      onClick={() => navigate(to)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && navigate(to)}
      style={{ cursor: 'pointer' }}
    >
      <div className="stat__top">
        <div className="stat__label">{label}</div>
        <span className={`stat__icon ${grad}`} aria-hidden>
          {icon}
        </span>
      </div>
      <div className="stat__value">
        <CountUp value={value} />
      </div>
      <div className={`stat__meta ${metaTone === 'danger' ? 'stat__meta--danger' : metaTone === 'muted' ? 'stat__meta--muted' : ''}`}>{meta}</div>
    </HoverCard>
  );
}

const STATUS_SLICES = [
  { key: 'tachesTerminees', name: 'Terminées', color: '#34d399' },
  { key: 'tachesEnCours', name: 'En cours', color: '#60a5fa' },
  { key: 'tachesNonCommencees', name: 'Non commencées', color: 'rgba(255,255,255,0.55)' },
] as const;

function StatusDonut({ d }: { d: DashboardDTO }) {
  const data = STATUS_SLICES.map((s) => ({ ...s, value: d[s.key] }));
  return (
    <section className="glass card" aria-labelledby="donut-title">
      <div className="card__head">
        <div>
          <h2 className="card__title" id="donut-title">
            Répartition des tâches
          </h2>
          <p className="card__sub">Par statut d’exécution</p>
        </div>
      </div>
      {d.totalTaches === 0 ? (
        <EmptyState title="Aucune tâche pour l’instant" text="Le graphique apparaîtra dès que des tâches seront créées." />
      ) : (
        <>
          <div style={{ position: 'relative', height: 230 }}>
            <ResponsiveContainer>
              <PieChart>
                <Pie data={data} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="96%" paddingAngle={3} cornerRadius={6} stroke="none" startAngle={90} endAngle={-270} isAnimationActive animationBegin={150} animationDuration={900} animationEasing="ease-out">
                  {data.map((s) => (
                    <Cell key={s.key} fill={s.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(v, n) => [plural(Number(v), 'tâche', 'tâches'), String(n)]}
                  contentStyle={{ borderRadius: 12, border: 'none', background: 'rgba(40,20,32,0.92)', color: '#fff' }}
                  itemStyle={{ color: '#fff' }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="donut-center">
              <div>
                <div className="stat__value">{d.totalTaches}</div>
                <div className="xsmall muted">tâches · {pct(d.tachesTerminees, d.totalTaches)} % terminées</div>
              </div>
            </div>
          </div>
          <div className="legend">
            {data.map((s) => (
              <div key={s.key} className="legend__item">
                <span className="legend__dot" style={{ background: s.color }} />
                {s.name}
                <span className="legend__value">{s.value}</span>
              </div>
            ))}
            <div className="legend__item">
              <span className="legend__dot" style={{ background: '#f87171' }} />
              En retard
              <span className="legend__value">{d.tachesEnRetard}</span>
            </div>
          </div>
        </>
      )}
    </section>
  );
}

function ProjectBars({ d }: { d: DashboardDTO }) {
  const navigate = useNavigate();
  const rows = [...d.avancementParProjet].sort((a, b) => b.enRetard - a.enRetard || b.avancement - a.avancement);
  return (
    <section className="glass card" aria-labelledby="bars-title">
      <div className="card__head">
        <div>
          <h2 className="card__title" id="bars-title">
            Avancement par projet
          </h2>
          <p className="card__sub">Part des tâches terminées · {plural(rows.length, 'projet', 'projets')}</p>
        </div>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="Aucun projet" text="Les projets apparaîtront ici avec leur taux d’avancement." />
      ) : (
        <div className="bars">
          {rows.slice(0, 8).map((p) => (
            <div
              key={p.id}
              className="bars__row link"
              role="link"
              tabIndex={0}
              style={{ cursor: 'pointer' }}
              onClick={() => navigate(`/projets/${p.id}`)}
              onKeyDown={(e) => e.key === 'Enter' && navigate(`/projets/${p.id}`)}
            >
              <span className={`square ${gradFor(p.id)}`} aria-hidden>
                {initialsOf(p.nom)}
              </span>
              <span className="bars__name" title={p.nom}>
                {p.nom}
              </span>
              <Progress value={p.avancement} label={`Avancement de ${p.nom}`} grad={gradFor(p.id)} />
              <span className="bars__value">
                {p.avancement} %
                {p.enRetard > 0 ? (
                  <div className="xsmall date-overdue" style={{ fontWeight: 600 }}>
                    {p.enRetard} en retard
                  </div>
                ) : null}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function SmallBars({ title, sub, rows }: { title: string; sub: string; rows: { label: string; value: number; grad: string }[] }) {
  const total = rows.reduce((s, r) => s + r.value, 0);
  return (
    <section className="glass card">
      <div className="card__head">
        <div>
          <h2 className="card__title">{title}</h2>
          <p className="card__sub">{sub}</p>
        </div>
      </div>
      <div className="bars">
        {rows.map((r) => (
          <div key={r.label} className="bars__row" style={{ gridTemplateColumns: '120px minmax(0,1fr) 72px' }}>
            <span className="bars__name">{r.label}</span>
            <Progress value={pct(r.value, total)} label={`${r.label} : ${r.value}`} grad={r.grad} />
            <span className="bars__value">
              {r.value} <span className="xsmall muted">({pct(r.value, total)} %)</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Charge de travail par employé : barres empilées (non commencées, en cours, terminées). */
function Workload({ d }: { d: DashboardDTO }) {
  const navigate = useNavigate();
  const rows = d.chargeParEmploye;
  const max = Math.max(1, ...rows.map((r) => r.nonCommencees + r.enCours + r.terminees));
  return (
    <section className="glass card" aria-labelledby="workload-title">
      <div className="card__head">
        <div>
          <h2 className="card__title" id="workload-title">
            Charge par employé
          </h2>
          <p className="card__sub">Tâches assignées dans {d.perimetre === 'GLOBAL' ? 'tous les projets' : 'vos projets'} · triées par travail restant</p>
        </div>
        <div className="legend legend--inline" aria-hidden>
          <span>
            <i className="legend__dot grad-grey" /> Non commencées
          </span>
          <span>
            <i className="legend__dot grad-blue" /> En cours
          </span>
          <span>
            <i className="legend__dot grad-emerald" /> Terminées
          </span>
        </div>
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={<Users size={24} />} title="Aucun employé" text="Les comptes employés créés par l’administrateur apparaîtront ici." />
      ) : (
        <div className="bars">
          {rows.map((r) => {
            const total = r.nonCommencees + r.enCours + r.terminees;
            return (
              <div
                key={r.id}
                className="bars__row bars__row--link"
                role="link"
                tabIndex={0}
                aria-label={`${fullName(r)} : ${r.nonCommencees} non commencées, ${r.enCours} en cours, ${r.terminees} terminées, ${r.enRetard} en retard. Voir ses tâches`}
                onClick={() => navigate(`/taches?assigneeId=${r.id}`)}
                onKeyDown={(e) => e.key === 'Enter' && navigate(`/taches?assigneeId=${r.id}`)}
              >
                <span className="avatar avatar--sm" aria-hidden>
                  {initials(r)}
                </span>
                <span className="bars__name">{fullName(r)}</span>
                <div className="stack-bar" aria-hidden>
                  <div className="stack-bar__track" style={{ width: `${(total / max) * 100}%` }}>
                    {r.nonCommencees ? <span className="grad-grey" style={{ flex: r.nonCommencees }} /> : null}
                    {r.enCours ? <span className="grad-blue" style={{ flex: r.enCours }} /> : null}
                    {r.terminees ? <span className="grad-emerald" style={{ flex: r.terminees }} /> : null}
                  </div>
                </div>
                <span className="bars__value">
                  {total === 0 ? (
                    <span className="muted">Aucune tâche</span>
                  ) : (
                    <>
                      {r.nonCommencees + r.enCours} à faire
                      {r.enRetard > 0 ? (
                        <div className="xsmall date-overdue" style={{ fontWeight: 600 }}>
                          {r.enRetard} en retard
                        </div>
                      ) : null}
                    </>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const q = useDashboard();
  const [creating, setCreating] = useState(false);
  const isChef = user?.role === 'CHEF_PROJET';
  const d = q.data;

  return (
    <>
      <PageHeader
        title="Tableau de bord"
        subtitle={
          d
            ? `${user?.role === 'ADMIN' ? 'Vue globale' : 'Vos projets'} · ${plural(d.totalProjets, 'projet', 'projets')} · ${plural(d.totalTaches, 'tâche', 'tâches')} · ${d.tachesEnRetard} en retard`
            : user?.role === 'ADMIN'
              ? 'Vue globale de tous les projets'
              : 'Vue de vos projets'
        }
        actions={
          <>
            <Button onClick={() => window.print()} disabled={!d} title="Imprimer le tableau de bord ou l’enregistrer en PDF">
              <Printer size={15} aria-hidden /> Imprimer / PDF
            </Button>
            {isChef ? (
              <Button variant="primary" onClick={() => setCreating(true)}>
                <Plus size={16} aria-hidden /> Nouveau projet
              </Button>
            ) : null}
          </>
        }
      />
      {d ? (
        <p className="print-only small">
          Imprimé le {new Date().toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })} par {user ? fullName(user) : ''}
        </p>
      ) : null}
      {q.isPending ? (
        <div className="grid grid--stats">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="glass stat">
              <Skeleton height={14} width="60%" />
              <Skeleton height={32} width="40%" />
              <Skeleton height={12} width="50%" />
            </div>
          ))}
        </div>
      ) : q.isError || !d ? (
        <div className="glass">
          <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
        </div>
      ) : (
        <div className="stack">
          <FadeIn>
            <div className="grid grid--stats">
              <Stat
                label="Total projets"
                value={d.totalProjets}
                icon={<FolderKanban size={17} />}
                grad="grad-violet"
                meta={`${d.projetsParStatut.TERMINE} terminé${d.projetsParStatut.TERMINE > 1 ? 's' : ''}`}
                metaTone="muted"
                to="/projets"
              />
              <Stat
                label="Tâches terminées"
                value={d.tachesTerminees}
                icon={<CheckCircle2 size={17} />}
                grad="grad-emerald"
                meta={`${pct(d.tachesTerminees, d.totalTaches)} % du total`}
                to="/taches?statut=TERMINEE"
              />
              <Stat
                label="En cours"
                value={d.tachesEnCours}
                icon={<Loader size={17} />}
                grad="grad-blue"
                meta={`${pct(d.tachesEnCours, d.totalTaches)} % du total`}
                metaTone="muted"
                to="/taches?statut=EN_COURS"
              />
              <Stat
                label="Non commencées"
                value={d.tachesNonCommencees}
                icon={<CircleDashed size={17} />}
                grad="grad-grey"
                meta={`${pct(d.tachesNonCommencees, d.totalTaches)} % du total`}
                metaTone="muted"
                to="/taches?statut=NON_COMMENCEE"
              />
              <Stat
                label="En retard"
                value={d.tachesEnRetard}
                icon={<AlarmClock size={17} />}
                grad="grad-red"
                meta={d.tachesEnRetard > 0 ? 'Date limite dépassée' : 'Aucun retard'}
                metaTone={d.tachesEnRetard > 0 ? 'danger' : 'good'}
                to="/taches?overdue=true"
              />
            </div>
          </FadeIn>
          {d.tachesEcheanceProche > 0 ? (
            <FadeIn delay={0.03}>
              <Link className="glass notice notice--warning" to="/taches?dueSoon=true">
                <span className="notice__icon grad-orange" aria-hidden>
                  <CalendarClock size={16} />
                </span>
                <span>
                  <strong>{plural(d.tachesEcheanceProche, 'tâche arrive', 'tâches arrivent')} à échéance</strong> aujourd’hui ou dans les 2 prochains jours.
                </span>
                <span className="notice__cta">
                  Voir <ChevronRight size={15} aria-hidden />
                </span>
              </Link>
            </FadeIn>
          ) : null}
          <FadeIn delay={0.05}>
            <div className="grid grid--main-side">
              <ProjectBars d={d} />
              <StatusDonut d={d} />
            </div>
          </FadeIn>
          <FadeIn delay={0.1}>
            <div className="grid grid--2">
              <SmallBars
                title="Tâches par priorité"
                sub="Toutes les tâches du périmètre"
                rows={[
                  { label: TASK_PRIORITY_LABELS.HAUTE, value: d.tachesParPriorite.HAUTE, grad: 'grad-red' },
                  { label: TASK_PRIORITY_LABELS.MOYENNE, value: d.tachesParPriorite.MOYENNE, grad: 'grad-orange' },
                  { label: TASK_PRIORITY_LABELS.FAIBLE, value: d.tachesParPriorite.FAIBLE, grad: 'grad-grey' },
                ]}
              />
              <SmallBars
                title="Projets par statut"
                sub="Statut calculé à partir des tâches"
                rows={[
                  { label: PROJECT_STATUS_LABELS.TERMINE, value: d.projetsParStatut.TERMINE, grad: 'grad-emerald' },
                  { label: PROJECT_STATUS_LABELS.EN_COURS, value: d.projetsParStatut.EN_COURS, grad: 'grad-blue' },
                  { label: PROJECT_STATUS_LABELS.NON_COMMENCE, value: d.projetsParStatut.NON_COMMENCE, grad: 'grad-grey' },
                ]}
              />
            </div>
          </FadeIn>
          <FadeIn delay={0.15}>
            <Workload d={d} />
          </FadeIn>
        </div>
      )}
      {creating ? <ProjectFormModal onClose={() => setCreating(false)} /> : null}
    </>
  );
}
