/** Fenêtre « Historique » d'une tâche : qui a changé quoi, et quand. */
import { m } from 'framer-motion';
import { History, PencilLine, PlusCircle, RefreshCw } from 'lucide-react';
import type { TaskDTO, TaskHistoryChange, TaskHistoryEntryDTO, TaskPriority, TaskStatus } from '@gp/shared';
import { errorMessage } from '../api/client';
import { useTaskHistory } from '../api/hooks';
import { formatDate, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS } from '../lib/format';
import { EmptyState, ErrorState, LoadingRows } from './Feedback';
import { Modal } from './Modal';

const FIELD_LABELS: Record<TaskHistoryChange['champ'], string> = {
  titre: 'Titre',
  description: 'Description',
  priorite: 'Priorité',
  statut: 'Statut',
  dateLimite: 'Date limite',
  assignee: 'Assignée à',
};

function display(champ: TaskHistoryChange['champ'], v: string | null): string {
  if (v === null || v === '') {
    if (champ === 'assignee') return 'personne';
    if (champ === 'description') return '(vide)';
    return '—';
  }
  if (champ === 'statut') return TASK_STATUS_LABELS[v as TaskStatus] ?? v;
  if (champ === 'priorite') return TASK_PRIORITY_LABELS[v as TaskPriority] ?? v;
  if (champ === 'dateLimite') return formatDate(v);
  return v.length > 80 ? `${v.slice(0, 80)}…` : v;
}

const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

const ACTION: Record<TaskHistoryEntryDTO['action'], { label: string; Icon: typeof History }> = {
  CREATION: { label: 'a créé la tâche', Icon: PlusCircle },
  MODIFICATION: { label: 'a modifié la tâche', Icon: PencilLine },
  STATUT: { label: 'a changé le statut', Icon: RefreshCw },
};

export function TaskHistoryModal({ task, onClose }: { task: TaskDTO; onClose: () => void }) {
  const q = useTaskHistory(task.id);
  return (
    <Modal title="Historique de la tâche" description={`« ${task.titre} » · ${task.projectNom}`} onClose={onClose} wide>
      {q.isPending ? (
        <LoadingRows rows={3} />
      ) : q.isError ? (
        <ErrorState message={errorMessage(q.error)} onRetry={() => q.refetch()} />
      ) : q.data.length === 0 ? (
        <EmptyState
          icon={<History size={24} />}
          title="Aucun changement enregistré"
          text="L’historique commence à la mise en service de cette fonction : les changements à venir apparaîtront ici."
        />
      ) : (
        <ol className="timeline">
          {q.data.map((e, i) => {
            const { label, Icon } = ACTION[e.action];
            const shown = e.action === 'CREATION' ? e.changements.filter((c) => c.apres !== null) : e.changements;
            return (
              <m.li
                key={e.id}
                className="timeline__item"
                initial={{ opacity: 0, x: -8 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: Math.min(i, 10) * 0.04 }}
              >
                <span className={`timeline__icon timeline__icon--${e.action.toLowerCase()}`} aria-hidden>
                  <Icon size={14} />
                </span>
                <div className="timeline__body">
                  <div className="timeline__head">
                    <strong>{e.auteur}</strong> {label}
                    <time className="timeline__time" dateTime={e.createdAt}>
                      {dateTime.format(new Date(e.createdAt))}
                    </time>
                  </div>
                  {shown.length ? (
                    <ul className="timeline__changes">
                      {shown.map((c, j) => (
                        <li key={j}>
                          <span className="muted">{FIELD_LABELS[c.champ]} :</span>{' '}
                          {e.action === 'CREATION' ? (
                            <strong>{display(c.champ, c.apres)}</strong>
                          ) : (
                            <>
                              <s className="muted">{display(c.champ, c.avant)}</s> → <strong>{display(c.champ, c.apres)}</strong>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </m.li>
            );
          })}
        </ol>
      )}
    </Modal>
  );
}
