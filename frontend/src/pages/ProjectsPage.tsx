import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FolderKanban, Plus, Search } from 'lucide-react';
import type { ProjectDTO, ProjectStatus } from '@gp/shared';
import { HoverCard } from '../components/Motion';
import { gradFor, initialsOf } from '../lib/colors';
import { errorMessage } from '../api/client';
import { useProjects } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { EmptyState, ErrorState, Skeleton } from '../components/Feedback';
import { Badge, Button, PageHeader, Progress } from '../components/ui';
import { ProjectFormModal } from '../forms/ProjectForm';
import { fullName, plural, PROJECT_STATUS_LABELS, projectStatusTone } from '../lib/format';
import { useDebounced } from '../lib/useDebounced';

function ProjectCard({ p, showChef }: { p: ProjectDTO; showChef: boolean }) {
  return (
    <HoverCard className="glass" style={{ display: 'flex' }}>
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

type StatusFilter = '' | ProjectStatus;

export function ProjectsPage() {
  const { user } = useAuth();
  const isChef = user?.role === 'CHEF_PROJET';
  const [search, setSearch] = useState('');
  const q = useDebounced(search.trim());
  const projects = useProjects(q || undefined);
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState<StatusFilter>('');
  const all = projects.data ?? [];
  const visible = status ? all.filter((p) => p.statut === status) : all;
  const late = all.filter((p) => p.tachesEnRetard > 0).length;

  const scope = user?.role === 'ADMIN' ? 'Tous les projets' : isChef ? 'Vos projets' : 'Projets auxquels vous participez';
  const subtitle = projects.data ? `${scope} · ${plural(all.length, 'projet', 'projets')} · ${late} avec des retards` : scope;

  return (
    <>
      <PageHeader
        title="Projets"
        subtitle={subtitle}
        actions={
          <>
            <div className="segmented" role="group" aria-label="Filtrer par statut">
              {(['', 'EN_COURS', 'NON_COMMENCE', 'TERMINE'] as const).map((s) => (
                <button key={s || 'all'} aria-pressed={status === s} onClick={() => setStatus(s)}>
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
      <div className="input-icon" style={{ maxWidth: 420, marginBottom: 16 }}>
        <Search size={16} aria-hidden />
        <input className="input" type="search" placeholder="Rechercher un projet…" aria-label="Rechercher un projet" value={search} maxLength={100} onChange={(e) => setSearch(e.target.value)} />
      </div>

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
      ) : visible.length === 0 && all.length > 0 && !q ? (
        <div className="glass">
          <EmptyState title="Aucun projet avec ce statut" text="Choisissez un autre statut ou « Tous »." />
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
            <ProjectCard key={p.id} p={p} showChef={!isChef} />
          ))}
        </div>
      )}
      {creating ? <ProjectFormModal onClose={() => setCreating(false)} /> : null}
    </>
  );
}
