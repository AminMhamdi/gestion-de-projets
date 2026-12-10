import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConfirmDialog } from '../src/components/Modal';
import { formatDate, initials, plural } from '../src/lib/format';
import { initialsOf } from '../src/lib/colors';
import { ApiError } from '../src/api/client';
import { applyServerErrors } from '../src/forms/useServerErrors';

describe('ConfirmDialog', () => {
  it('le bouton reste désactivé tant que le texte de confirmation ne correspond pas', async () => {
    const onConfirm = vi.fn();
    render(<ConfirmDialog title="Supprimer ?" danger typeToConfirm="Projet A" message="msg" confirmLabel="Supprimer" onConfirm={onConfirm} onClose={() => {}} />);
    const btn = screen.getByRole('button', { name: 'Supprimer' });
    expect(btn).toBeDisabled();
    await userEvent.type(screen.getByLabelText(/Pour confirmer/), 'projet b');
    expect(btn).toBeDisabled();
    await userEvent.clear(screen.getByLabelText(/Pour confirmer/));
    await userEvent.type(screen.getByLabelText(/Pour confirmer/), 'projet a');
    expect(btn).toBeEnabled();
    await userEvent.click(btn);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('empêche la double confirmation pendant le traitement', async () => {
    let resolve!: () => void;
    const onConfirm = vi.fn(() => new Promise<void>((r) => (resolve = r)));
    render(<ConfirmDialog title="Supprimer ?" message="msg" confirmLabel="Valider" onConfirm={onConfirm} onClose={() => {}} />);
    const btn = screen.getByRole('button', { name: 'Valider' });
    await userEvent.click(btn);
    await userEvent.click(btn);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    resolve();
  });

  it('signale une action irréversible', () => {
    render(<ConfirmDialog title="T" danger message="m" confirmLabel="OK" onConfirm={() => {}} onClose={() => {}} />);
    expect(screen.getByText(/définitive/)).toBeInTheDocument();
  });
});

describe('formatage', () => {
  it('date française sans décalage de fuseau', () => expect(formatDate('2026-12-01')).toBe('1 déc. 2026'));
  it('initiales', () => {
    expect(initials({ prenom: 'leïla', nom: 'ben salah' })).toBe('LB');
    expect(initialsOf('Refonte du site vitrine')).toBe('RS');
  });
  it('pluriel', () => {
    expect(plural(1, 'tâche', 'tâches')).toBe('1 tâche');
    expect(plural(3, 'tâche', 'tâches')).toBe('3 tâches');
  });
});

describe('applyServerErrors', () => {
  it('place l’erreur sous le champ et n’affiche pas de doublon global', () => {
    const setError = vi.fn();
    const err = new ApiError(409, 'PROJECT_NAME_TAKEN', 'Un projet porte déjà ce nom.', { nom: 'Un projet porte déjà ce nom.' });
    expect(applyServerErrors(err, setError, ['nom'])).toBeNull();
    expect(setError).toHaveBeenCalledWith('nom', expect.objectContaining({ message: 'Un projet porte déjà ce nom.' }), { shouldFocus: true });
  });
  it('affiche le message global si aucun champ ne correspond', () => {
    const err = new ApiError(409, 'PROJECT_NOT_FINISHED', 'Ce projet contient 2 tâches.');
    expect(applyServerErrors(err, vi.fn(), ['nom'])).toBe('Ce projet contient 2 tâches.');
  });
});
