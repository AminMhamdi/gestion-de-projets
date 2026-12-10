/**
 * Vue Kanban : une colonne par statut. Glisser une carte dans une autre colonne
 * change le statut (mêmes droits et mêmes règles que la liste : l'API revérifie).
 * Alternative clavier : le menu « Statut » de chaque carte.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, LayoutGroup, m } from 'framer-motion';
import { CalendarClock, GripVertical, History } from 'lucide-react';
import { TASK_STATUSES, type TaskDTO, type TaskStatus } from '@gp/shared';
import { errorMessage } from '../api/client';
import { taskApi, useMutate } from '../api/hooks';
import { useToast } from './Feedback';
import { ConfirmDialog } from './Modal';
import { formatDate, fullName, initials, priorityTone, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from '../lib/format';
import { TaskHistoryModal } from './TaskHistory';
import { DeadlineBadge, StatusControl, useCanSetStatus } from './TaskList';
import { Badge, Button } from './ui';

const COLUMN_GRAD: Record<TaskStatus, string> = { NON_COMMENCEE: 'grad-grey', EN_COURS: 'grad-blue', TERMINEE: 'grad-emerald' };

function KanbanCard({ task, onHistory, draggingId, setDraggingId }: { task: TaskDTO; onHistory: (t: TaskDTO) => void; draggingId: string | null; setDraggingId: (id: string | null) => void }) {
  const canEdit = useCanSetStatus()(task);
  return (
    // L'enveloppe animée (framer-motion) porte le déplacement entre colonnes ;
    // l'article natif porte le glisser-déposer HTML5.
    <m.div
      layout
      layoutId={`kanban-${task.id}`}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: draggingId === task.id ? 0.45 : 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
    >
    <article
      className={`kanban-card glass ${canEdit ? 'kanban-card--draggable' : ''}`}
      draggable={canEdit}
      onDragStart={(e) => {
        e.dataTransfer.setData('text/plain', task.id);
        e.dataTransfer.effectAllowed = 'move';
        setDraggingId(task.id);
      }}
      onDragEnd={() => setDraggingId(null)}
      aria-label={`${task.titre}, ${TASK_STATUS_LABELS[task.statut]}`}
    >
      <div className="kanban-card__top">
        {canEdit ? <GripVertical size={14} className="kanban-card__grip" aria-hidden /> : null}
        <Badge tone={priorityTone[task.priorite]}>{TASK_PRIORITY_LABELS[task.priorite]}</Badge>
        <DeadlineBadge task={task} />
        <span style={{ flex: 1 }} />
        <Button variant="ghost" icon size="sm" onClick={() => onHistory(task)} aria-label={`Historique de ${task.titre}`} title="Historique">
          <History size={14} />
        </Button>
      </div>
      <div className="kanban-card__title">{task.titre}</div>
      <Link className="kanban-card__project link" to={`/projets/${task.projectId}`}>
        {task.projectNom}
      </Link>
      <div className="kanban-card__foot">
        <span className={`kanban-card__date ${task.enRetard ? 'date-overdue' : ''}`}>
          <CalendarClock size={13} aria-hidden /> {formatDate(task.dateLimite)}
        </span>
        {task.assignee ? (
          <span className="avatar avatar--sm" title={fullName(task.assignee)} aria-label={`Assignée à ${fullName(task.assignee)}`}>
            {initials(task.assignee)}
          </span>
        ) : (
          <span className="xsmall muted">Non assignée</span>
        )}
      </div>
      {canEdit ? (
        <div className="kanban-card__status">
          <StatusControl task={task} canEdit />
        </div>
      ) : null}
    </article>
    </m.div>
  );
}

/** Colonne : reçoit les cartes déposées et applique le changement de statut. */
function Column({ status, tasks, all, onHistory, draggingId, setDraggingId, onDropTask }: {
  onDropTask: (id: string) => void;
  status: TaskStatus;
  tasks: TaskDTO[];
  all: TaskDTO[];
  onHistory: (t: TaskDTO) => void;
  draggingId: string | null;
  setDraggingId: (id: string | null) => void;
}) {
  const [over, setOver] = useState(false);
  const dragged = all.find((t) => t.id === draggingId) ?? null;
  return (
    <section
      className={`kanban-col glass ${over ? 'kanban-col--over' : ''}`}
      aria-label={`${TASK_STATUS_LABELS[status]} : ${tasks.length} tâche${tasks.length > 1 ? 's' : ''}`}
      onDragOver={(e) => {
        if (!dragged || dragged.statut === status) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        setDraggingId(null);
        const id = e.dataTransfer.getData('text/plain');
        if (id) onDropTask(id);
      }}
    >
      <header className="kanban-col__head">
        <span className={`kanban-col__dot ${COLUMN_GRAD[status]}`} aria-hidden />
        <h2 className="kanban-col__title">{TASK_STATUS_LABELS[status]}</h2>
        <m.span key={tasks.length} className="kanban-col__count" initial={{ scale: 0.7 }} animate={{ scale: 1 }}>
          {tasks.length}
        </m.span>
      </header>
      <div className="kanban-col__body">
        <AnimatePresence initial={false}>
          {tasks.map((t) => (
            <KanbanCard key={t.id} task={t} onHistory={onHistory} draggingId={draggingId} setDraggingId={setDraggingId} />
          ))}
        </AnimatePresence>
        {tasks.length === 0 ? <p className="kanban-col__empty">{over ? 'Déposez la tâche ici' : 'Aucune tâche'}</p> : null}
      </div>
    </section>
  );
}

export function KanbanBoard({ tasks }: { tasks: TaskDTO[] }) {
  const toast = useToast();
  const mutation = useMutate(taskApi.setStatus);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [history, setHistory] = useState<TaskDTO | null>(null);
  const [reopen, setReopen] = useState<{ task: TaskDTO; target: TaskStatus } | null>(null);
  // Déplacement affiché tout de suite (optimiste), annulé si l'API refuse.
  const [optimistic, setOptimistic] = useState<Record<string, TaskStatus>>({});

  const view = tasks.map((t) => (optimistic[t.id] && optimistic[t.id] !== t.statut ? { ...t, statut: optimistic[t.id]! } : t));

  const apply = async (task: TaskDTO, target: TaskStatus) => {
    setOptimistic((o) => ({ ...o, [task.id]: target }));
    try {
      await mutation.mutateAsync({ id: task.id, statut: target });
      toast.success(`« ${task.titre} » : ${TASK_STATUS_LABELS[target].toLowerCase()}.`);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setOptimistic((o) => {
        const next = { ...o };
        delete next[task.id];
        return next;
      });
    }
  };

  const onDropTask = (target: TaskStatus, id: string) => {
    const task = view.find((t) => t.id === id);
    if (!task || task.statut === target) return;
    // Rouvrir une tâche terminée demande une confirmation (A8), comme dans la liste.
    if (task.statut === 'TERMINEE') setReopen({ task, target });
    else void apply(task, target);
  };

  return (
    <LayoutGroup>
      <div className="kanban">
        {TASK_STATUSES.map((s) => (
          <Column
            key={s}
            status={s}
            tasks={view.filter((t) => t.statut === s)}
            all={view}
            onHistory={setHistory}
            draggingId={draggingId}
            setDraggingId={setDraggingId}
            onDropTask={(id) => onDropTask(s, id)}
          />
        ))}
      </div>
      {reopen ? (
        <ConfirmDialog
          title="Rouvrir cette tâche ?"
          message={
            <>
              « {reopen.task.titre} » est terminée. La passer à « {TASK_STATUS_LABELS[reopen.target]} » la comptera de nouveau comme non terminée dans
              l’avancement du projet.
            </>
          }
          confirmLabel="Rouvrir la tâche"
          onClose={() => setReopen(null)}
          onConfirm={async () => {
            const r = reopen;
            setReopen(null);
            await apply(r.task, r.target);
          }}
        />
      ) : null}
      {history ? <TaskHistoryModal task={history} onClose={() => setHistory(null)} /> : null}
    </LayoutGroup>
  );
}
