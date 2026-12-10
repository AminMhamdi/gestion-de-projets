import type { UserDTO } from '@gp/shared';

export interface UserRow {
  id: string;
  prenom: string;
  nom: string;
  email: string;
  role: UserDTO['role'];
  created_at: Date;
  updated_at: Date;
}

/** Colonnes publiques : password_hash et session_version ne sortent jamais. */
export const USER_COLUMNS = 'id, prenom, nom, email, role, created_at, updated_at';

export const toUserDTO = (r: UserRow): UserDTO => ({
  id: r.id,
  prenom: r.prenom,
  nom: r.nom,
  email: r.email,
  role: r.role,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});
