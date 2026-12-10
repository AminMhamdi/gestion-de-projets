/** Reporte les erreurs de champ renvoyées par l'API sur les champs du formulaire. */
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError } from '../api/client';

export function applyServerErrors<T extends FieldValues>(err: unknown, setError: UseFormSetError<T>, known: string[]): string | null {
  if (err instanceof ApiError) {
    let mapped = false;
    for (const [field, message] of Object.entries(err.fields)) {
      if (known.includes(field)) {
        setError(field as Path<T>, { type: 'server', message }, { shouldFocus: !mapped });
        mapped = true;
      }
    }
    // Si l'erreur est affichée sous le champ concerné, inutile de la répéter en haut du formulaire.
    return mapped ? null : err.message;
  }
  return 'Une erreur inattendue est survenue. Réessayez.';
}
