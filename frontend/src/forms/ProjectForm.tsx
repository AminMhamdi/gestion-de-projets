import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { LIMITS, projectCreateSchema, type ProjectDTO } from '@gp/shared';
import type { z } from 'zod';
import { projectApi, useAvailability, useMutate } from '../api/hooks';
import { Alert, useToast } from '../components/Feedback';
import { Modal, ModalCancelButton } from '../components/Modal';
import { Button, TextAreaField, TextField } from '../components/ui';
import { applyServerErrors } from './useServerErrors';

type FormIn = z.input<typeof projectCreateSchema>;
type FormOut = z.output<typeof projectCreateSchema>;

export function ProjectFormModal({ project, onClose, onSaved }: { project?: ProjectDTO; onClose: () => void; onSaved?: (p: ProjectDTO) => void }) {
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const create = useMutate(projectApi.create);
  const update = useMutate(projectApi.update);
  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(projectCreateSchema),
    mode: 'onTouched',
    defaultValues: { nom: project?.nom ?? '', description: project?.description ?? '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const saved = project ? await update.mutateAsync({ id: project.id, body: values }) : await create.mutateAsync(values);
      toast.success(project ? 'Projet mis à jour.' : `Projet « ${saved.nom} » créé.`);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      setFormError(applyServerErrors(err, setError, ['nom', 'description']));
    }
  });

  const nom = watch('nom') ?? '';
  const description = watch('description') ?? '';
  const cleanNom = nom.trim().replace(/\s+/g, ' ');
  const nameChanged = !project || cleanNom.toLowerCase() !== project.nom.toLowerCase();
  const availability = useAvailability(
    '/projects/name-available',
    { nom: cleanNom, excludeId: project?.id },
    nameChanged && cleanNom.length >= LIMITS.projectName.min && cleanNom.length <= LIMITS.projectName.max,
  );
  const nameTaken = availability === 'taken';
  return (
    <Modal
      title={project ? 'Modifier le projet' : 'Nouveau projet'}
      description={project ? undefined : 'Vous serez le chef de ce projet.'}
      onClose={onClose}
      busy={isSubmitting}
      dirty={isDirty}
    >
      <form className="stack" onSubmit={onSubmit} noValidate>
        {formError ? <Alert>{formError}</Alert> : null}
        <TextField
          label="Nom du projet"
          required
          maxLength={LIMITS.projectName.max + 20}
          hint={availability === 'checking' ? 'Vérification du nom…' : availability === 'available' ? 'Nom disponible.' : 'Unique, entre 3 et 100 caractères.'}
          counter={{ value: nom.trim().length, max: LIMITS.projectName.max }}
          error={errors.nom?.message ?? (nameTaken ? `Un projet s’appelle déjà « ${cleanNom} » (majuscules et espaces ne comptent pas). Choisissez un autre nom, par exemple en précisant l’année ou le client.` : undefined)}
          {...register('nom')}
        />
        <TextAreaField
          label="Description"
          hint="Facultative."
          counter={{ value: description.length, max: LIMITS.description.max }}
          error={errors.description?.message}
          {...register('description')}
        />
        <div className="form-actions">
          <ModalCancelButton disabled={isSubmitting} />
          <Button
            type="submit"
            variant="primary"
            loading={isSubmitting}
            disabled={nameTaken || (project ? !isDirty : false)}
            title={nameTaken ? 'Ce nom est déjà utilisé : modifiez-le pour continuer.' : project && !isDirty ? 'Aucune modification à enregistrer.' : undefined}
          >
            {project ? 'Enregistrer' : 'Créer le projet'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
