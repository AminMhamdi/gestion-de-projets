import { memo, useEffect, useState, type Dispatch, type SetStateAction } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, History, ListTodo, Pencil, Trash2 } from 'lucide-react';
import { TASK_STATUSES, type Paginated, type TaskDTO, type TaskStatus } from '@gp/shared';
import { errorMessage } from '../api/client';
import { taskApi, useMutate } from '../api/hooks';
import { useAuth } from '../auth/AuthContext';
import { TaskFormModal } from '../forms/TaskForm';
import { formatDate, fullName, priorityTone, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, taskStatusTone } from '../lib/format';
import { EmptyState, ErrorState, LoadingRows, useToast } from './Feedback';
import { ConfirmDialog } from './Modal';
import { TaskHistoryModal } from './TaskHistory';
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

// affichage seulement, l'API refait la vérification
export function useCanSetStatus() {
  const { user } = useAuth();
  return (t: TaskDTO) => user?.role === 'CHEF_PROJET' || (user?.role === 'EMPLOYE' && t.assignee?.id === user.id);
}

// A8 : rouvrir une tâche terminée demande confirmation
export function useStatusChange(task: TaskDTO) {
  const toast = useToast();
  const mutation = useMutate(taskApi.setStatus);
  const [reopen, setReopen] = useState<TaskStatus | null>(null);
  const apply = async (statut: TaskStatus) => {
    try {
      await mutation.mutateAsync({ id: task.id, statut });
      toast.success(`« ${task.titre} » : ${TASK_STATUS_LABELS[statut].toLowerCase()}.`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };
  const request = (statut: TaskStatus) => {
    if (statut === task.statut || mutation.isPending) return;
    if (task.statut === 'TERMINEE') setReopen(statut);
    else void apply(statut);
  };
  const dialog = reopen ? (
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
  ) : null;
  return { request, dialog, pending: mutation.isPending };
}

export function DeadlineBadge({ task }: { task: TaskDTO }) {
  if (task.enRetard) return <Badge tone="danger">En retard</Badge>;
  if (task.echeanceProche) return <Badge tone="warning">Échéance proche</Badge>;
  return null;
}

export function StatusControl({ task, canEdit }: { task: TaskDTO; canEdit: boolean }) {
  const change = useStatusChange(task);
  if (!canEdit) {
    return (
      <Badge tone={taskStatusTone[task.statut]} dot>
        {TASK_STATUS_LABELS[task.statut]}
      </Badge>
    );
  }
  return (
    <>
      <select
        className="select"
        style={{ minHeight: 34, padding: '4px 32px 4px 12px', fontSize: 13, width: 160 }}
        value={task.statut}
        disabled={change.pending}
        aria-label={`Statut de la tâche ${task.titre}`}
        onChange={(e) => change.request(e.target.value as TaskStatus)}
      >
        {TASK_STATUSES.map((s) => (
          <option key={s} value={s}>
            {TASK_STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      {change.dialog}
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

type SortProp = Props['sort'];

// défini hors de TaskList, sinon le bouton perd le focus à chaque tri
function SortHeader({ sort, field, children }: { sort: SortProp; field: SortField; children: React.ReactNode }) {
  if (!sort) return <>{children}</>;
  const active = sort.field === field;
  return (
    <button className="th-sort" aria-pressed={active} onClick={() => sort.onChange(field)}>
      {children}
      {active ? sort.order === 'asc' ? <ArrowUp size={12} aria-label="croissant" /> : <ArrowDown size={12} aria-label="décroissant" /> : null}
    </button>
  );
}

interface RowProps {
  t: TaskDTO;
  showProject: boolean;
  showAssignee: boolean;
  canEdit: boolean;
  isChef: boolean;
  onHistory: Dispatch<SetStateAction<TaskDTO | null>>;
  onEdit: Dispatch<SetStateAction<TaskDTO | null>>;
  onDelete: Dispatch<SetStateAction<TaskDTO | null>>;
}

// memo : évite de redessiner toutes les lignes quand une seule change
const TaskRow = memo(function TaskRow({ t, showProject, showAssignee, canEdit, isChef, onHistory, onEdit, onDelete }: RowProps) {
  return (
    <tr>
      <td style={{ maxWidth: 340 }}>
        <div className="cell-title">{t.titre}</div>
        {t.description ? (
          <div className="cell-sub cell-sub--clamp" title={t.description}>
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
        {t.enRetard || t.echeanceProche ? (
          <div>
            <DeadlineBadge task={t} />
          </div>
        ) : null}
      </td>
      {showAssignee ? <td>{t.assignee ? fullName(t.assignee) : <span className="muted">Non assignée</span>}</td> : null}
      <td>
        <StatusControl task={t} canEdit={canEdit} />
      </td>
      <td className="cell-actions">
        <div className="row-actions">
          <Button variant="ghost" icon size="sm" onClick={() => onHistory(t)} aria-label={`Historique de ${t.titre}`} title="Historique">
            <History size={15} />
          </Button>
          {isChef ? (
            <>
              <Button variant="ghost" icon size="sm" onClick={() => onEdit(t)} aria-label={`Modifier ${t.titre}`} title="Modifier">
                <Pencil size={15} />
              </Button>
              <Button
                variant="ghost"
                icon
                size="sm"
                className="btn--ghost-danger"
                onClick={() => onDelete(t)}
                disabled={t.statut === 'EN_COURS'}
                aria-label={`Supprimer ${t.titre}`}
                title={t.statut === 'EN_COURS' ? 'Suppression impossible : la tâche est en cours.' : 'Supprimer'}
              >
                <Trash2 size={15} />
              </Button>
            </>
          ) : null}
        </div>
      </td>
    </tr>
  );
});

export function TaskList({ data, isPending, isError, error, refetch, showProject = true, sort, onPage, empty }: Props) {
  const { user } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState<TaskDTO | null>(null);
  const [deleting, setDeleting] = useState<TaskDTO | null>(null);
  const [history, setHistory] = useState<TaskDTO | null>(null);
  const remove = useMutate(taskApi.remove);
  const canSetStatus = useCanSetStatus();

  // Page vidée (dernière tâche supprimée, lien trop ancien) : on revient à la dernière page existante.
  const lastPage = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const pageIsPastEnd = !!data && data.items.length === 0 && data.total > 0 && data.page > lastPage;
  useEffect(() => {
    if (pageIsPastEnd && onPage) onPage(lastPage);
  }, [pageIsPastEnd, lastPage, onPage]);

  if (isPending && !data) return <LoadingRows />;
  if (isError) return <ErrorState message={errorMessage(error)} onRetry={refetch} />;
  if (pageIsPastEnd && onPage) return <LoadingRows />;
  if (!data || data.items.length === 0) return <EmptyState icon={<ListTodo size={26} />} {...empty} />;

  const isChef = user?.role === 'CHEF_PROJET';
  // Pour un employé, la colonne « Assignée à » répéterait toujours son propre nom.
  const showAssignee = user?.role !== 'EMPLOYE';
  const pages = lastPage;

  return (
    <>
      <div className="table-wrap" aria-busy={isPending}>
        <table className="table">
          <thead>
            <tr>
              <th scope="col">
                <SortHeader sort={sort} field="titre">Tâche</SortHeader>
              </th>
              {showProject ? <th scope="col">Projet</th> : null}
              <th scope="col">
                <SortHeader sort={sort} field="priorite">Priorité</SortHeader>
              </th>
              <th scope="col">
                <SortHeader sort={sort} field="dateLimite">Date limite</SortHeader>
              </th>
              {showAssignee ? <th scope="col">Assignée à</th> : null}
              <th scope="col">
                <SortHeader sort={sort} field="statut">Statut</SortHeader>
              </th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((t) => (
              <TaskRow
                key={t.id}
                t={t}
                showProject={showProject}
                showAssignee={showAssignee}
                canEdit={canSetStatus(t)}
                isChef={isChef}
                onHistory={setHistory}
                onEdit={setEditing}
                onDelete={setDeleting}
              />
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

      {history ? <TaskHistoryModal task={history} onClose={() => setHistory(null)} /> : null}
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
