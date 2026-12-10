/** Création et modification d'une tâche par le chef de projet. */
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { LIMITS, taskCreateSchema, TASK_PRIORITIES, TASK_STATUSES, type TaskDTO } from '@gp/shared';
import type { z } from 'zod';
import { taskApi, useEmployees, useMutate, useProjects } from '../api/hooks';
import { Alert, useToast } from '../components/Feedback';
import { Modal } from '../components/Modal';
import { Button, SelectField, TextAreaField, TextField } from '../components/ui';
import { fullName, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, todayLocal } from '../lib/format';
import { applyServerErrors } from './useServerErrors';

type FormIn = z.input<typeof taskCreateSchema>;
type FormOut = z.output<typeof taskCreateSchema>;

interface Props {
  task?: TaskDTO;
  /** Projet imposé (création depuis la fiche projet). */
  projectId?: string;
  /** Projet présélectionné mais modifiable. */
  defaultProjectId?: string;
  onClose: () => void;
}

export function TaskFormModal({ task, projectId, defaultProjectId, onClose }: Props) {
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const projects = useProjects();
  const employees = useEmployees();
  const create = useMutate(taskApi.create);
  const update = useMutate(taskApi.update);
  const today = todayLocal();

  // Une date déjà dépassée reste acceptée tant qu'elle n'est pas modifiée.
  const minDate = task && task.dateLimite < today ? task.dateLimite : today;
  const schema = taskCreateSchema.refine((v) => v.dateLimite >= today || (task !== undefined && v.dateLimite === task.dateLimite), {
    message: "La date limite ne peut pas être dans le passé. Choisissez aujourd'hui ou une date future.",
    path: ['dateLimite'],
  });

  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    defaultValues: {
      projectId: task?.projectId ?? projectId ?? defaultProjectId ?? '',
      titre: task?.titre ?? '',
      description: task?.description ?? '',
      priorite: task?.priorite ?? 'MOYENNE',
      statut: task?.statut ?? 'NON_COMMENCEE',
      dateLimite: task?.dateLimite ?? '',
      assigneeId: task?.assignee?.id ?? '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      if (task) {
        const { projectId: _ignored, ...body } = values;
        await update.mutateAsync({ id: task.id, body });
        toast.success('Tâche mise à jour.');
      } else {
        await create.mutateAsync(values);
        toast.success(`Tâche « ${values.titre} » créée.`);
      }
      onClose();
    } catch (err) {
      setFormError(applyServerErrors(err, setError, ['projectId', 'titre', 'description', 'priorite', 'statut', 'dateLimite', 'assigneeId']));
    }
  });

  const titre = watch('titre') ?? '';
  const description = watch('description') ?? '';
  const ownProjects = projects.data ?? [];
  const noProject = !task && !projectId && projects.isSuccess && ownProjects.length === 0;

  return (
    <Modal title={task ? 'Modifier la tâche' : 'Nouvelle tâche'} onClose={onClose} busy={isSubmitting} wide>
      <form className="stack" onSubmit={onSubmit} noValidate>
        {formError ? <Alert>{formError}</Alert> : null}
        {noProject ? <Alert tone="warning">Créez d’abord un projet : chaque tâche appartient obligatoirement à un projet.</Alert> : null}
        <div className="form-grid">
          <div className="span-2">
            {task || projectId ? (
              <TextField
                label="Projet"
                readOnly
                value={task?.projectNom ?? ownProjects.find((p) => p.id === projectId)?.nom ?? ''}
                hint="Une tâche reste dans le projet où elle a été créée."
              />
            ) : (
              <SelectField label="Projet" required error={errors.projectId?.message} {...register('projectId')}>
                <option value="">{projects.isPending ? 'Chargement…' : 'Choisir un projet'}</option>
                {ownProjects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nom}
                  </option>
                ))}
              </SelectField>
            )}
          </div>
          <div className="span-2">
            <TextField
              label="Titre"
              required
              hint="Entre 3 et 150 caractères, unique dans le projet."
              counter={{ value: titre.trim().length, max: LIMITS.taskTitle.max }}
              error={errors.titre?.message}
              {...register('titre')}
            />
          </div>
          <TextField label="Date limite" type="date" required min={minDate} error={errors.dateLimite?.message} {...register('dateLimite')} />
          <SelectField label="Priorité" required error={errors.priorite?.message} {...register('priorite')}>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {TASK_PRIORITY_LABELS[p]}
              </option>
            ))}
          </SelectField>
          <SelectField label="Assignée à" hint="Facultatif : la tâche peut rester non assignée." error={errors.assigneeId?.message} {...register('assigneeId')}>
            <option value="">Non assignée</option>
            {(employees.data ?? []).map((e) => (
              <option key={e.id} value={e.id}>
                {fullName(e)}
              </option>
            ))}
          </SelectField>
          <SelectField label="Statut" required error={errors.statut?.message} {...register('statut')}>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {TASK_STATUS_LABELS[s]}
              </option>
            ))}
          </SelectField>
          <div className="span-2">
            <TextAreaField
              label="Description"
              hint="Facultative."
              counter={{ value: description.length, max: LIMITS.description.max }}
              error={errors.description?.message}
              {...register('description')}
            />
          </div>
        </div>
        <div className="form-actions">
          <Button onClick={onClose} disabled={isSubmitting}>
            Annuler
          </Button>
          <Button type="submit" variant="primary" loading={isSubmitting} disabled={noProject || (task ? !isDirty : false)}>
            {task ? 'Enregistrer' : 'Créer la tâche'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
