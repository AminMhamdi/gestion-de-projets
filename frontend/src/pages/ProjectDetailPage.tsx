import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ChevronLeft, Pencil, Plus, Trash2 } from 'lucide-react';
import { canDeleteProject } from '@gp/shared';
import { ApiError, errorMessage } from '../api/client';
import { projectApi, useMutate, useProject, useTasks } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { EmptyState, ErrorState, LoadingRows, useToast } from '../components/Feedback';
import { ConfirmDialog } from '../components/Modal';
import { TaskList, type SortField } from '../components/TaskList';
import { Badge, Button, Card, PageHeader, Progress } from '../components/ui';
import { ProjectFormModal } from '../forms/ProjectForm';
import { DeleteProjectMessage, ProjectPeriod } from './ProjectsPage';
import { TaskFormModal } from '../forms/TaskForm';
import { fullName, plural, PROJECT_STATUS_LABELS, projectStatusTone } from '../lib/format';

export function ProjectDetailPage() {
  const { id = '' } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const project = useProject(id);
  const [sort, setSort] = useState<{ field: SortField; order: 'asc' | 'desc' }>({ field: 'dateLimite', order: 'asc' });
  const [page, setPage] = useState(1);
  const tasks = useTasks({ projectId: id, sort: sort.field, order: sort.order, page, pageSize: 20 }, project.isSuccess);
  const [editing, setEditing] = useState(false);
  const [creatingTask, setCreatingTask] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const remove = useMutate(projectApi.remove);

  const back = (
    <Link to="/projets" className="breadcrumb">
      <ChevronLeft size={16} aria-hidden /> Projets
    </Link>
  );

  if (project.isPending) return <div className="glass" style={{ marginTop: 24 }}><LoadingRows /></div>;
  if (project.isError) {
    const notFound = project.error instanceof ApiError && (project.error.status === 404 || project.error.status === 400);
    return (
      <>
        {back}
        <div className="glass">
          {notFound ? (
            <EmptyState title="Projet introuvable" text="Ce projet n’existe pas ou vous n’y avez pas accès." action={<Link className="btn btn--primary" to="/projets">Voir les projets</Link>} />
          ) : (
            <ErrorState message={errorMessage(project.error)} onRetry={() => project.refetch()} />
          )}
        </div>
      </>
    );
  }

  const p = project.data;
  const isOwner = user?.role === 'CHEF_PROJET' && p.chef.id === user.id;
  const blocked = !canDeleteProject(p);
  const openTasks = p.totalTaches - p.tachesTerminees;

  return (
    <>
      <PageHeader
        back={back}
        title={p.nom}
        subtitle={
          <span className="row">
            <Badge tone={projectStatusTone[p.statut]} dot>
              {PROJECT_STATUS_LABELS[p.statut]}
            </Badge>
            <span>Chef de projet : {fullName(p.chef)}</span>
            <ProjectPeriod p={p} />
          </span>
        }
        actions={
          isOwner ? (
            <>
              <Button onClick={() => setEditing(true)}>
                <Pencil size={15} aria-hidden /> Modifier
              </Button>
              <Button
                onClick={() => setDeleting(true)}
                disabled={blocked}
                aria-describedby={blocked ? 'delete-help' : undefined}
              >
                <Trash2 size={15} aria-hidden /> Supprimer
              </Button>
            </>
          ) : null
        }
      />
      {isOwner && blocked ? (
        <p id="delete-help" className="xsmall muted" style={{ marginTop: -16, marginBottom: 16 }}>
          Suppression possible seulement quand le projet est terminé ({plural(openTasks, 'tâche non terminée', 'tâches non terminées')}).
        </p>
      ) : null}

      <div className="stack">
        <Card>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}>
            <div>
              <div className="xsmall muted">Avancement</div>
              <div className="stat__value">{p.avancement} %</div>
            </div>
            <div>
              <div className="xsmall muted">Terminées</div>
              <div className="stat__value">{p.tachesTerminees}</div>
            </div>
            <div>
              <div className="xsmall muted">En cours</div>
              <div className="stat__value">{p.tachesEnCours}</div>
            </div>
            <div>
              <div className="xsmall muted">Non commencées</div>
              <div className="stat__value">{p.tachesNonCommencees}</div>
            </div>
            <div>
              <div className="xsmall muted">En retard</div>
              <div className="stat__value" style={p.tachesEnRetard ? { color: 'var(--danger)' } : undefined}>
                {p.tachesEnRetard}
              </div>
            </div>
          </div>
          <div style={{ marginTop: 16 }}>
            <Progress value={p.avancement} label="Avancement du projet" />
          </div>
          {p.description ? (
            <p className="small" style={{ margin: '16px 0 0', whiteSpace: 'pre-wrap' }}>
              {p.description}
            </p>
          ) : null}
        </Card>

        <section className="glass">
          <div className="row" style={{ justifyContent: 'space-between', padding: '16px 16px 0' }}>
            <h2 className="card__title" style={{ margin: 0 }}>
              {user?.role === 'EMPLOYE' ? 'Mes tâches dans ce projet' : 'Tâches'}
            </h2>
            {isOwner ? (
              <Button variant="primary" size="sm" onClick={() => setCreatingTask(true)}>
                <Plus size={15} aria-hidden /> Nouvelle tâche
              </Button>
            ) : null}
          </div>
          <TaskList
            data={tasks.data}
            isPending={tasks.isPending}
            isError={tasks.isError}
            error={tasks.error}
            refetch={() => tasks.refetch()}
            showProject={false}
            sort={{
              field: sort.field,
              order: sort.order,
              onChange: (field) => {
                setSort((s) => ({ field, order: s.field === field && s.order === 'asc' ? 'desc' : 'asc' }));
                setPage(1);
              },
            }}
            onPage={setPage}
            empty={
              isOwner
                ? {
                    title: 'Aucune tâche dans ce projet',
                    text: 'Ajoutez des tâches : le statut du projet se calculera automatiquement.',
                    action: (
                      <Button variant="primary" onClick={() => setCreatingTask(true)}>
                        <Plus size={17} aria-hidden /> Nouvelle tâche
                      </Button>
                    ),
                  }
                : { title: 'Aucune tâche dans ce projet' }
            }
          />
        </section>
      </div>

      {editing ? <ProjectFormModal project={p} onClose={() => setEditing(false)} /> : null}
      {creatingTask ? <TaskFormModal projectId={p.id} onClose={() => setCreatingTask(false)} /> : null}
      {deleting ? (
        <ConfirmDialog
          title="Supprimer le projet ?"
          danger
          typeToConfirm={p.nom}
          message={<DeleteProjectMessage p={p} />}
          confirmLabel="Supprimer le projet"
          onClose={() => setDeleting(false)}
          onConfirm={async () => {
            try {
              await remove.mutateAsync(p.id);
              toast.success('Projet supprimé.');
              navigate('/projets', { replace: true });
            } catch (err) {
              toast.error(errorMessage(err));
              setDeleting(false);
            }
          }}
        />
      ) : null}
    </>
  );
}
