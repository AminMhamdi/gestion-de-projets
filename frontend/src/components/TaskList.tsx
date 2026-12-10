/**
 * Liste de tâches réutilisable (page Tâches, Mes tâches, fiche projet).
 * Les actions proposées dépendent du rôle ; l'API revérifie chaque action.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, ListTodo, Pencil, Trash2 } from 'lucide-react';
import { TASK_STATUSES, type Paginated, type TaskDTO, type TaskStatus } from '@gp/shared';
import { errorMessage } from '../api/client';
import { taskApi, useMutate } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { TaskFormModal } from '../forms/TaskForm';
import { formatDate, fullName, priorityTone, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, taskStatusTone } from '../lib/format';
import { EmptyState, ErrorState, LoadingRows, useToast } from './Feedback';
import { ConfirmDialog } from './Modal';
import { Badge, Button } from './ui';

export type SortField = 'dateLimite' | 'priorite' | 'statut' | 'titre';

interface Props {
  data?: Paginated<TaskDTO>;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => void;
  showProject?: boolean;
  sort?: { field: string; order: 'asc' | 'desc'; onChange: (field: SortField) => void };
  onPage?: (page: number) => void;
  empty: { title: string; text?: string; action?: React.ReactNode };
}

function StatusControl({ task, canEdit }: { task: TaskDTO; canEdit: boolean }) {
  const toast = useToast();
  const mutation = useMutate(taskApi.setStatus);
  const [reopen, setReopen] = useState<TaskStatus | null>(null);
  if (!canEdit) {
    return (
      <Badge tone={taskStatusTone[task.statut]} dot>
        {TASK_STATUS_LABELS[task.statut]}
      </Badge>
    );
  }
  const apply = async (statut: TaskStatus) => {
    try {
      await mutation.mutateAsync({ id: task.id, statut });
      toast.success(`« ${task.titre} » : ${TASK_STATUS_LABELS[statut].toLowerCase()}.`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const onChange = (statut: TaskStatus) => {
    if (statut === task.statut) return;
    // Rouvrir une tâche terminée demande une confirmation (A8).
    if (task.statut === 'TERMINEE') setReopen(statut);
    else void apply(statut);
  };
  return (
    <>
      <select
        className="select"
        style={{ minHeight: 34, padding: '4px 32px 4px 12px', fontSize: 13, width: 160 }}
        value={task.statut}
        disabled={mutation.isPending}
        aria-label={`Statut de la tâche ${task.titre}`}
        onChange={(e) => onChange(e.target.value as TaskStatus)}
      >
        {TASK_STATUSES.map((s) => (
          <option key={s} value={s}>
            {TASK_STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      {reopen ? (
        <ConfirmDialog
          title="Rouvrir cette tâche ?"
          message={
            <>
              « {task.titre} » est terminée. La passer à « {TASK_STATUS_LABELS[reopen]} » la comptera de nouveau comme non terminée dans l’avancement du
              projet.
            </>
          }
          confirmLabel="Rouvrir la tâche"
          onClose={() => setReopen(null)}
          onConfirm={async () => {
            await apply(reopen);
            setReopen(null);
          }}
        />
      ) : null}
    </>
  );
}

function DueDate({ task }: { task: TaskDTO }) {
  return (
    <span className={task.enRetard ? 'date-overdue' : undefined}>
      {formatDate(task.dateLimite)}
      {task.enRetard ? <span className="sr-only"> (en retard)</span> : null}
    </span>
  );
}

export function TaskList({ data, isPending, isError, error, refetch, showProject = true, sort, onPage, empty }: Props) {
  const { user } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState<TaskDTO | null>(null);
  const [deleting, setDeleting] = useState<TaskDTO | null>(null);
  const remove = useMutate(taskApi.remove);

  if (isPending && !data) return <LoadingRows />;
  if (isError) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;
  if (!data || data.items.length === 0) return <EmptyState icon={<ListTodo size={26} />} {...empty} />;

  const isChef = user?.role === 'CHEF_PROJET';
  const canSetStatus = (t: TaskDTO) => isChef || (user?.role === 'EMPLOYE' && t.assignee?.id === user.id);
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));

  const SortHeader = ({ field, children }: { field: SortField; children: React.ReactNode }) =>
    sort ? (
      <button className="th-sort" aria-pressed={sort.field === field} onClick={() => sort.onChange(field)}>
        {children}
        {sort.field === field ? sort.order === 'asc' ? <ArrowUp size={12} aria-label="croissant" /> : <ArrowDown size={12} aria-label="décroissant" /> : null}
      </button>
    ) : (
      <>{children}</>
    );

  const actions = (t: TaskDTO) =>
    isChef ? (
      <div className="row" style={{ justifyContent: 'flex-end', gap: 4, flexWrap: 'nowrap' }}>
        <Button variant="ghost" icon size="sm" onClick={() => setEditing(t)} aria-label={`Modifier ${t.titre}`}>
          <Pencil size={15} />
        </Button>
        <Button variant="ghost" icon size="sm" onClick={() => setDeleting(t)} aria-label={`Supprimer ${t.titre}`}>
          <Trash2 size={15} />
        </Button>
      </div>
    ) : null;

  return (
    <>
      <div className="table-wrap" aria-busy={isPending}>
        <table className="table">
          <thead>
            <tr>
              <th scope="col">
                <SortHeader field="titre">Tâche</SortHeader>
              </th>
              {showProject ? <th scope="col">Projet</th> : null}
              <th scope="col">
                <SortHeader field="priorite">Priorité</SortHeader>
              </th>
              <th scope="col">
                <SortHeader field="dateLimite">Date limite</SortHeader>
              </th>
              <th scope="col">Assignée à</th>
              <th scope="col">
                <SortHeader field="statut">Statut</SortHeader>
              </th>
              {isChef ? (
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {data.items.map((t) => (
              <tr key={t.id}>
                <td style={{ maxWidth: 340 }}>
                  <div className="cell-title">{t.titre}</div>
                  {t.description ? (
                    <div className="cell-sub" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {t.description}
                    </div>
                  ) : null}
                </td>
                {showProject ? (
                  <td>
                    <Link className="link" to={`/projets/${t.projectId}`}>
                      {t.projectNom}
                    </Link>
                  </td>
                ) : null}
                <td>
                  <Badge tone={priorityTone[t.priorite]}>{TASK_PRIORITY_LABELS[t.priorite]}</Badge>
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>
                  <DueDate task={t} />
                  {t.enRetard ? (
                    <div>
                      <Badge tone="danger">En retard</Badge>
                    </div>
                  ) : null}
                </td>
                <td>{t.assignee ? fullName(t.assignee) : <span className="muted">Non assignée</span>}</td>
                <td>
                  <StatusControl task={t} canEdit={canSetStatus(t)} />
                </td>
                {isChef ? <td className="cell-actions">{actions(t)}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>

      </div>

      {onPage && data.total > data.pageSize ? (
        <nav className="pagination" aria-label="Pagination">
          <span>
            {(data.page - 1) * data.pageSize + 1}–{Math.min(data.page * data.pageSize, data.total)} sur {data.total}
          </span>
          <div className="row">
            <Button size="sm" disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>
              Précédent
            </Button>
            <span>
              Page {data.page} / {pages}
            </span>
            <Button size="sm" disabled={data.page >= pages} onClick={() => onPage(data.page + 1)}>
              Suivant
            </Button>
          </div>
        </nav>
      ) : null}

      {editing ? <TaskFormModal task={editing} onClose={() => setEditing(null)} /> : null}
      {deleting ? (
        <ConfirmDialog
          title="Supprimer la tâche ?"
          danger
          message={
            <>
              La tâche <strong>« {deleting.titre} »</strong> du projet « {deleting.projectNom} » sera supprimée.
            </>
          }
          confirmLabel="Supprimer"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            try {
              await remove.mutateAsync(deleting.id);
              toast.success('Tâche supprimée.');
              setDeleting(null);
            } catch (err) {
              toast.error(errorMessage(err));
            }
          }}
        />
      ) : null}
    </>
  );
}
