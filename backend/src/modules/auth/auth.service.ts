import type { LoginInput, UserDTO } from '@gp/shared';
import { pool } from '../../db/pool.js';
import { unauthorized } from '../../lib/errors.js';
import { getDummyHash, verifyPassword } from '../../lib/password.js';
import { signSession } from '../../lib/session.js';
import { USER_COLUMNS, toUserDTO, type UserRow } from '../users/users.mapper.js';

const INVALID = 'Adresse e-mail ou mot de passe incorrect.';

export async function login(input: LoginInput): Promise<{ token: string; user: UserDTO }> {
  const { rows } = await pool.query<UserRow & { password_hash: string; session_version: number }>(
    `SELECT ${USER_COLUMNS}, password_hash, session_version FROM users WHERE lower(email) = $1`,
    [input.email],
  );
  const row = rows[0];
  const ok = await verifyPassword(input.password, row?.password_hash ?? (await getDummyHash()));
  // Message identique dans les deux cas : on ne révèle pas si le compte existe.
  if (!row || !ok) throw unauthorized(INVALID, 'INVALID_CREDENTIALS');
  return { token: signSession(row.id, row.session_version), user: toUserDTO(row) };
}

export async function getMe(userId: string): Promise<UserDTO> {
  const { rows } = await pool.query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [userId]);
  if (!rows[0]) throw unauthorized();
  return toUserDTO(rows[0]);
}
