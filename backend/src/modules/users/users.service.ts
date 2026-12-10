import type { EmployeeOptionDTO, UserCreateInput, UserDeletionCheckDTO, UserDTO, UserUpdateInput } from '@gp/shared';
import type { z } from 'zod';
import type { userListQuerySchema } from '@gp/shared';
import { pool, withTransaction, type Queryable } from '../../db/pool.js';
import { conflict, forbidden, notFound } from '../../lib/errors.js';
import { hashPassword } from '../../lib/password.js';
import { USER_COLUMNS, toUserDTO, type UserRow } from './users.mapper.js';

type ListQuery = z.output<typeof userListQuerySchema>;

export async function listUsers(query: ListQuery): Promise<UserDTO[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (query.role) {
    params.push(query.role);
    where.push(`role = $${params.length}`);
  }
  if (query.q) {
    params.push(`%${query.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
    const p = `$${params.length}`;
    where.push(`(f_unaccent(prenom || ' ' || nom) ILIKE f_unaccent(${p}) OR f_unaccent(nom || ' ' || prenom) ILIKE f_unaccent(${p}) OR email ILIKE ${p})`);
  }
  const { rows } = await pool.query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY nom, prenom`,
    params,
  );
  return rows.map(toUserDTO);
}

export async function listEmployees(): Promise<EmployeeOptionDTO[]> {
  const { rows } = await pool.query<EmployeeOptionDTO>(
    `SELECT id, prenom, nom FROM users WHERE role = 'EMPLOYE' ORDER BY nom, prenom`,
  );
  return rows;
}

async function getManageableUser(db: Queryable, id: string, lock = false): Promise<UserRow> {
  const { rows } = await db.query<UserRow>(
    `SELECT ${USER_COLUMNS} FROM users WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`,
    [id],
  );
  const user = rows[0];
  if (!user) throw notFound('Utilisateur introuvable. Il a peut-être déjà été supprimé.');
  if (user.role === 'ADMIN') {
    throw forbidden('Les comptes administrateurs ne se gèrent pas depuis l’interface (voir le guide d’installation).');
  }
  return user;
}

export async function getUser(id: string): Promise<UserDTO> {
  const { rows } = await pool.query<UserRow>(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1`, [id]);
  if (!rows[0]) throw notFound('Utilisateur introuvable.');
  return toUserDTO(rows[0]);
}

export async function createUser(input: UserCreateInput): Promise<UserDTO> {
  const hash = await hashPassword(input.password);
  const { rows } = await pool.query<UserRow>(
    `INSERT INTO users (prenom, nom, email, password_hash, role)
     VALUES ($1, $2, $3, $4, $5) RETURNING ${USER_COLUMNS}`,
    [input.prenom, input.nom, input.email, hash, input.role],
  );
  return toUserDTO(rows[0]!);
}

export async function updateUser(id: string, input: UserUpdateInput): Promise<UserDTO> {
  const passwordHash = input.password ? await hashPassword(input.password) : null;
  return withTransaction(async (db) => {
    const current = await getManageableUser(db, id, true);
    const sets: string[] = [];
    const params: unknown[] = [];
    const set = (col: string, value: unknown) => {
      params.push(value);
      sets.push(`${col} = $${params.length}`);
    };
    if (input.prenom !== undefined) set('prenom', input.prenom);
    if (input.nom !== undefined) set('nom', input.nom);
    if (input.email !== undefined) set('email', input.email);
    if (input.role !== undefined && input.role !== current.role) set('role', input.role);
    if (passwordHash) set('password_hash', passwordHash);
    // Changement de mot de passe ou de rôle : les sessions ouvertes sont révoquées.
    if (passwordHash || (input.role !== undefined && input.role !== current.role)) {
      sets.push('session_version = session_version + 1');
    }
    if (sets.length === 0) return toUserDTO(current);
    params.push(id);
    const { rows } = await db.query<UserRow>(
      `UPDATE users SET ${sets.join(', ')} WHERE id = $${params.length} RETURNING ${USER_COLUMNS}`,
      params,
    );
    return toUserDTO(rows[0]!);
  });
}

async function computeDeletionCheck(db: Queryable, user: UserRow, lock: boolean): Promise<UserDeletionCheckDTO> {
  if (user.role === 'CHEF_PROJET') {
    const { rows } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM projects WHERE chef_id = $1', [user.id]);
    const n = rows[0]!.n;
    return {
      allowed: n === 0,
      reason: n === 0 ? null : `Ce chef de projet dirige ${n} projet${n > 1 ? 's' : ''}. Il ne peut pas être supprimé tant qu’il en dirige.`,
      tachesEnCours: [],
      tachesADesaffecter: 0,
      projetsDiriges: n,
    };
  }
  const { rows } = await db.query<{ id: string; titre: string; statut: string; project_nom: string }>(
    `SELECT t.id, t.titre, t.statut, p.nom AS project_nom
       FROM tasks t JOIN projects p ON p.id = t.project_id
      WHERE t.assignee_id = $1
      ORDER BY p.nom, t.titre
      ${lock ? 'FOR UPDATE OF t' : ''}`,
    [user.id],
  );
  const enCours = rows.filter((r) => r.statut === 'EN_COURS').map((r) => ({ id: r.id, titre: r.titre, projectNom: r.project_nom }));
  return {
    allowed: enCours.length === 0,
    reason:
      enCours.length === 0
        ? null
        : `Cet employé a ${enCours.length} tâche${enCours.length > 1 ? 's' : ''} en cours. Terminez-les ou réaffectez-les avant de supprimer le compte.`,
    tachesEnCours: enCours,
    tachesADesaffecter: rows.length,
    projetsDiriges: 0,
  };
}

export async function deletionCheck(id: string): Promise<UserDeletionCheckDTO> {
  const user = await getManageableUser(pool, id);
  return computeDeletionCheck(pool, user, false);
}

// Suppression transactionnelle : verrou sur le compte et ses tâches pour qu'aucune
// tâche ne passe « En cours » entre la vérification et la suppression.
export async function deleteUser(id: string, actorId: string): Promise<{ tachesDesaffectees: number }> {
  if (id === actorId) throw forbidden('Vous ne pouvez pas supprimer votre propre compte.');
  return withTransaction(async (db) => {
    const user = await getManageableUser(db, id, true);
    const check = await computeDeletionCheck(db, user, true);
    if (!check.allowed) {
      throw conflict(
        user.role === 'CHEF_PROJET' ? 'CHEF_HAS_PROJECTS' : 'USER_HAS_TASKS_IN_PROGRESS',
        check.reason!,
        undefined,
        check,
      );
    }
    // les chefs concernés sont prévenus que ces tâches n'ont plus de responsable
    await db.query(
      `INSERT INTO notifications (user_id, type, message, task_id, project_id)
       SELECT p.chef_id, 'TACHE_SANS_RESPONSABLE',
              'La tâche « ' || t.titre || ' » (' || p.nom || ') n''a plus de responsable : le compte de ' || $2 || ' a été supprimé. Confiez-la à un autre employé.',
              t.id, p.id
         FROM tasks t JOIN projects p ON p.id = t.project_id
        WHERE t.assignee_id = $1 AND t.statut <> 'TERMINEE'`,
      [id, `${user.prenom} ${user.nom}`],
    );
    // Décision A3 : les tâches restantes deviennent non assignées.
    // Chaque désaffectation est tracée dans l'historique de la tâche.
    const unassigned = await db.query(
      `WITH upd AS (UPDATE tasks SET assignee_id = NULL WHERE assignee_id = $1 RETURNING id)
       INSERT INTO task_history (task_id, auteur_id, auteur_label, action, changements)
       SELECT upd.id, $2, COALESCE((SELECT prenom || ' ' || nom FROM users WHERE id = $2), 'Administrateur'), 'MODIFICATION',
              jsonb_build_array(jsonb_build_object('champ', 'assignee', 'avant', $3::text, 'apres', NULL))
         FROM upd`,
      [id, actorId, `${user.prenom} ${user.nom} (compte supprimé)`],
    );
    await db.query('DELETE FROM users WHERE id = $1', [id]);
    return { tachesDesaffectees: unassigned.rowCount ?? 0 };
  });
}
