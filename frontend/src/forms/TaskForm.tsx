/** Création et modification d'une tâche par le chef de projet. */
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { addYearsISO, LIMITS, MAX_DEADLINE_YEARS, taskCreateSchema, TASK_PRIORITIES, TASK_STATUSES, type TaskDTO } from '@gp/shared';
import type { z } from 'zod';
import { taskApi, useAvailability, useEmployees, useMutate, useProjects } from '../api/hooks';
import { Alert, useToast } from '../components/Feedback';
import { ConfirmDialog, Modal, ModalCancelButton } from '../components/Modal';
import { Button, SelectField, TextAreaField, TextField } from '../components/ui';
import { formatDate, fullName, TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, todayLocal } from '../lib/format';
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
  const maxDate = addYearsISO(today, MAX_DEADLINE_YEARS);
  const schema = taskCreateSchema
    .refine((v) => v.dateLimite >= today || (task !== undefined && v.dateLimite === task.dateLimite), {
      message: "La date limite ne peut pas être dans le passé. Choisissez aujourd'hui ou une date future.",
      path: ['dateLimite'],
    })
    .refine((v) => v.dateLimite <= maxDate || (task !== undefined && v.dateLimite === task.dateLimite), {
      message: `Vérifiez l'année : la date limite doit être au plus tard le ${formatDate(maxDate)}.`,
      path: ['dateLimite'],
    });
  const [pendingReopen, setPendingReopen] = useState<FormOut | null>(null);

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

  const save = async (values: FormOut) => {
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
  };
  const onSubmit = handleSubmit(async (values) => {
    // Rouvrir une tâche terminée est permis mais doit être volontaire.
    if (task?.statut === 'TERMINEE' && values.statut !== 'TERMINEE') {
      setPendingReopen(values);
      return;
    }
    await save(values);
  });

  const titre = watch('titre') ?? '';
  const description = watch('description') ?? '';
  const dateLimite = watch('dateLimite') ?? '';
  const statut = watch('statut');
  const selectedProject = task?.projectId ?? projectId ?? watch('projectId') ?? '';
  const ownProjects = projects.data ?? [];
  const noProject = !task && !projectId && projects.isSuccess && ownProjects.length === 0;
  const cleanTitre = titre.trim().replace(/\s+/g, ' ');
  const titleChanged = !task || cleanTitre.toLowerCase() !== task.titre.toLowerCase();
  const availability = useAvailability(
    '/tasks/title-available',
    { projectId: selectedProject, titre: cleanTitre, excludeId: task?.id },
    !!selectedProject && titleChanged && cleanTitre.length >= LIMITS.taskTitle.min && cleanTitre.length <= LIMITS.taskTitle.max,
  );
  const titleTaken = availability === 'taken';
  const keepsPastDeadline = !!task && task.dateLimite < today && dateLimite === task.dateLimite && statut !== 'TERMINEE';

  return (
    <>
    <Modal title={task ? 'Modifier la tâche' : 'Nouvelle tâche'} onClose={onClose} busy={isSubmitting || !!pendingReopen} dirty={isDirty} wide>
      <form className="stack" onSubmit={onSubmit} noValidate>
        {formError ? <Alert>{formError}</Alert> : null}
        {noProject ? <Alert tone="warning">Créez d’abord un projet : chaque tâche appartient obligatoirement à un projet.</Alert> : null}
        {keepsPastDeadline ? (
          <Alert tone="warning">
            La date limite actuelle ({formatDate(task!.dateLimite)}) est dépassée : la tâche reste « en retard ». Vous pouvez enregistrer d’autres
            modifications sans la changer ; pour la remettre dans les temps, choisissez une nouvelle date à partir d’aujourd’hui.
          </Alert>
        ) : null}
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
              hint={
                availability === 'checking'
                  ? 'Vérification du titre…'
                  : availability === 'available'
                    ? 'Titre disponible dans ce projet.'
                    : 'Entre 3 et 150 caractères, unique dans le projet.'
              }
              counter={{ value: titre.trim().length, max: LIMITS.taskTitle.max }}
              error={
                errors.titre?.message ??
                (titleTaken ? `Ce projet contient déjà une tâche « ${cleanTitre} ». Donnez un titre plus précis (étape, livrable, version…).` : undefined)
              }
              {...register('titre')}
            />
          </div>
          <TextField
            label="Date limite"
            type="date"
            required
            min={minDate}
            max={task && task.dateLimite > maxDate ? task.dateLimite : maxDate}
            hint={`Entre aujourd’hui et le ${formatDate(maxDate)}.`}
            error={errors.dateLimite?.message}
            {...register('dateLimite')}
          />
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
          <ModalCancelButton disabled={isSubmitting} />
          <Button
            type="submit"
            variant="primary"
            loading={isSubmitting}
            disabled={noProject || titleTaken || (task ? !isDirty : false)}
            title={
              titleTaken
                ? 'Ce titre existe déjà dans le projet : modifiez-le pour continuer.'
                : task && !isDirty
                  ? 'Aucune modification à enregistrer.'
                  : undefined
            }
          >
            {task ? 'Enregistrer' : 'Créer la tâche'}
          </Button>
        </div>
      </form>
    </Modal>
    {pendingReopen ? (
      <ConfirmDialog
        title="Rouvrir cette tâche ?"
        message={`« ${task!.titre} » est terminée. En la passant à « ${TASK_STATUS_LABELS[pendingReopen.statut]} », elle redevient active et compte de nouveau dans l’avancement du projet.`}
        confirmLabel="Rouvrir et enregistrer"
        onConfirm={async () => {
          const values = pendingReopen;
          setPendingReopen(null);
          await save(values);
        }}
        onClose={() => setPendingReopen(null)}
      />
    ) : null}
    </>
  );
}
