/** Création et modification d'un compte (administrateur). */
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { MANAGEABLE_ROLES, passwordSchema, userCreateSchema, type UserDTO } from '@gp/shared';
import { userApi, useAvailability, useMutate } from '../api/hooks';
import { Alert, useToast } from '../components/Feedback';
import { Modal, ModalCancelButton } from '../components/Modal';
import { Button, SelectField, TextField } from '../components/ui';
import { fullName, ROLE_LABELS } from '../lib/format';
import { applyServerErrors } from './useServerErrors';

const editSchema = userCreateSchema.extend({ password: z.union([z.literal(''), passwordSchema]) });
type FormIn = z.input<typeof editSchema>;
type FormOut = z.output<typeof editSchema>;

export function UserFormModal({ user, onClose }: { user?: UserDTO; onClose: () => void }) {
  const toast = useToast();
  const [formError, setFormError] = useState<string | null>(null);
  const create = useMutate(userApi.create);
  const update = useMutate(userApi.update);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting, dirtyFields, isDirty },
  } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(user ? editSchema : userCreateSchema),
    mode: 'onTouched',
    defaultValues: {
      prenom: user?.prenom ?? '',
      nom: user?.nom ?? '',
      email: user?.email ?? '',
      role: (user?.role as (typeof MANAGEABLE_ROLES)[number]) ?? 'EMPLOYE',
      password: '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      if (user) {
        // N'envoie que les champs modifiés ; mot de passe vide = inchangé.
        const body = Object.fromEntries(
          Object.entries(values).filter(([k, v]) => dirtyFields[k as keyof FormIn] && !(k === 'password' && v === '')),
        );
        if (Object.keys(body).length === 0) return onClose();
        await update.mutateAsync({ id: user.id, body });
        toast.success(`Compte de ${values.prenom} ${values.nom} mis à jour.`);
      } else {
        await create.mutateAsync(values);
        toast.success(`Compte de ${values.prenom} ${values.nom} créé.`);
      }
      onClose();
    } catch (err) {
      setFormError(applyServerErrors(err, setError, ['prenom', 'nom', 'email', 'role', 'password']));
    }
  });

  const email = (watch('email') ?? '').trim().toLowerCase();
  const emailLooksValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
  const availability = useAvailability(
    '/users/email-available',
    { email, excludeId: user?.id },
    emailLooksValid && email !== user?.email.toLowerCase(),
  );
  const emailTaken = availability === 'taken';
  return (
    <Modal title={user ? `Modifier ${fullName(user)}` : 'Nouvel utilisateur'} onClose={onClose} busy={isSubmitting} dirty={isDirty}>
      <form className="stack" onSubmit={onSubmit} noValidate>
        {formError ? <Alert>{formError}</Alert> : null}
        <div className="form-grid">
          <TextField label="Prénom" required autoComplete="off" error={errors.prenom?.message} {...register('prenom')} />
          <TextField label="Nom" required autoComplete="off" error={errors.nom?.message} {...register('nom')} />
          <div className="span-2">
            <TextField
              label="Adresse e-mail"
              type="email"
              required
              autoComplete="off"
              hint={availability === 'checking' ? 'Vérification de l’adresse…' : availability === 'available' ? 'Adresse disponible.' : 'Sert d’identifiant de connexion. Elle doit être unique.'}
              error={errors.email?.message ?? (emailTaken ? 'Cette adresse est déjà utilisée par un autre compte. Chaque personne doit avoir sa propre adresse : vérifiez l’orthographe ou utilisez une autre adresse.' : undefined)}
              {...register('email')}
            />
          </div>
          <div className="span-2">
            <SelectField
              label="Rôle"
              required
              hint={user ? 'Un changement de rôle déconnecte l’utilisateur.' : undefined}
              error={errors.role?.message}
              {...register('role')}
            >
              {MANAGEABLE_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </SelectField>
          </div>
          <div className="span-2">
            <TextField
              label={user ? 'Nouveau mot de passe' : 'Mot de passe initial'}
              type="password"
              required={!user}
              autoComplete="new-password"
              hint={
                user
                  ? 'Laissez vide pour ne pas le changer. S’il est changé, l’utilisateur sera déconnecté.'
                  : 'Au moins 8 caractères, avec au moins une lettre et un chiffre. Transmettez-le à l’utilisateur de façon sûre.'
              }
              error={errors.password?.message}
              {...register('password')}
            />
          </div>
        </div>
        <div className="form-actions">
          <ModalCancelButton disabled={isSubmitting} />
          <Button
            type="submit"
            variant="primary"
            loading={isSubmitting}
            disabled={emailTaken || (user ? !isDirty : false)}
            title={emailTaken ? 'Cette adresse est déjà utilisée : modifiez-la pour continuer.' : user && !isDirty ? 'Aucune modification à enregistrer.' : undefined}
          >
            {user ? 'Enregistrer' : 'Créer le compte'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
