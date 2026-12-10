/**
 * Projets : RG-01 (statut calculé via la vue project_overview), RG-02 (nom unique),
 * RG-03 (suppression seulement si vide), RG-07 (le chef ne gère que ses projets).
 */
import type { ProjectCreateInput, ProjectDTO, ProjectUpdateInput } from '@gp/shared';
import { pool, withTransaction, type Queryable } from '../../db/pool.js';
import { conflict, forbidden, notFound } from '../../lib/errors.js';
import { likePattern, projectScope } from '../../lib/scope.js';
import type { AuthUser } from '../../middleware/auth.js';

interface ProjectRow {
  id: string;
  nom: string;
  description: string | null;
  chef_id: string;
  chef_prenom: string;
  chef_nom: string;
  statut: ProjectDTO['statut'];
  avancement: number;
  total_taches: number;
  taches_non_commencees: number;
  taches_en_cours: number;
  taches_terminees: number;
  taches_en_retard: number;
  created_at: Date;
  updated_at: Date;
}

const SELECT = `
  SELECT po.*, u.prenom AS chef_prenom, u.nom AS chef_nom
    FROM project_overview po
    JOIN users u ON u.id = po.chef_id`;

const toDTO = (r: ProjectRow): ProjectDTO => ({
  id: r.id,
  nom: r.nom,
  description: r.description,
  chef: { id: r.chef_id, prenom: r.chef_prenom, nom: r.chef_nom },
  statut: r.statut,
  avancement: r.avancement,
  totalTaches: r.total_taches,
  tachesNonCommencees: r.taches_non_commencees,
  tachesEnCours: r.taches_en_cours,
  tachesTerminees: r.taches_terminees,
  tachesEnRetard: r.taches_en_retard,
  createdAt: r.created_at.toISOString(),
  updatedAt: r.updated_at.toISOString(),
});

export async function listProjects(actor: AuthUser, q?: string): Promise<ProjectDTO[]> {
  const params: unknown[] = [];
  const where = [projectScope(actor, 'po', params)];
  if (q) {
    params.push(likePattern(q));
    where.push(`f_unaccent(po.nom) ILIKE f_unaccent($${params.length})`);
  }
  const { rows } = await pool.query<ProjectRow>(`${SELECT} WHERE ${where.join(' AND ')} ORDER BY lower(po.nom)`, params);
  return rows.map(toDTO);
}

export async function getProject(actor: AuthUser, id: string): Promise<ProjectDTO> {
  const params: unknown[] = [id];
  const { rows } = await pool.query<ProjectRow>(
    `${SELECT} WHERE po.id = $1 AND ${projectScope(actor, 'po', params)}`,
    params,
  );
  if (!rows[0]) throw notFound('Projet introuvable ou inaccessible.');
  return toDTO(rows[0]);
}

/** Vérifie que le projet existe et appartient au chef ; renvoie 404 sinon (pas de fuite d'existence). */
export async function assertOwnProject(actor: AuthUser, projectId: string, db: Queryable = pool, lock = false): Promise<void> {
  if (actor.role !== 'CHEF_PROJET') throw forbidden();
  const { rows } = await db.query<{ chef_id: string }>(
    `SELECT chef_id FROM projects WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`,
    [projectId],
  );
  if (!rows[0] || rows[0].chef_id !== actor.id) throw notFound('Projet introuvable ou inaccessible.');
}

export async function createProject(actor: AuthUser, input: ProjectCreateInput): Promise<ProjectDTO> {
  if (actor.role !== 'CHEF_PROJET') throw forbidden('Seul un chef de projet peut créer un projet.');
  const { rows } = await pool.query<{ id: string }>(
    'INSERT INTO projects (nom, description, chef_id) VALUES ($1, $2, $3) RETURNING id',
    [input.nom, input.description, actor.id],
  );
  return getProject(actor, rows[0]!.id);
}

export async function updateProject(actor: AuthUser, id: string, input: ProjectUpdateInput): Promise<ProjectDTO> {
  await withTransaction(async (db) => {
    await assertOwnProject(actor, id, db, true);
    const sets: string[] = [];
    const params: unknown[] = [];
    if (input.nom !== undefined) {
      params.push(input.nom);
      sets.push(`nom = $${params.length}`);
    }
    if (input.description !== undefined) {
      params.push(input.description);
      sets.push(`description = $${params.length}`);
    }
    params.push(id);
    await db.query(`UPDATE projects SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  });
  return getProject(actor, id);
}

export async function deleteProject(actor: AuthUser, id: string): Promise<void> {
  await withTransaction(async (db) => {
    await assertOwnProject(actor, id, db, true);
    const { rows } = await db.query<{ n: number }>('SELECT count(*)::int AS n FROM tasks WHERE project_id = $1', [id]);
    const n = rows[0]!.n;
    if (n > 0) {
      throw conflict(
        'PROJECT_NOT_EMPTY',
        `Ce projet contient ${n} tâche${n > 1 ? 's' : ''}. Supprimez-${n > 1 ? 'les' : 'la'} avant de supprimer le projet.`,
        undefined,
        { totalTaches: n },
      );
    }
    await db.query('DELETE FROM projects WHERE id = $1', [id]);
  });
}
