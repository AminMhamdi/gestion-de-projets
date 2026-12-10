import { addYearsISO, MAX_DEADLINE_YEARS, todayISO, type ProjectCreateInput, type ProjectDTO, type ProjectUpdateInput } from '@gp/shared';
import { config } from '../../config.js';
import { pool, withTransaction, type Queryable } from '../../db/pool.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { likePattern, projectScope } from '../../lib/scope.js';
import type { AuthUser } from '../../middleware/auth.js';
import { frDate, notifyAdmins } from '../notifications/notifications.service.js';

interface ProjectRow {
  id: string;
  nom: string;
  description: string | null;
  chef_id: string;
  chef_prenom: string;
  chef_nom: string;
  date_debut: string;
  date_fin: string;
  fin_depassee: boolean;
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
  SELECT po.*, u.prenom AS chef_prenom, u.nom AS chef_nom,
         (po.date_fin < CURRENT_DATE AND po.statut <> 'TERMINE') AS fin_depassee
    FROM project_overview po
    JOIN users u ON u.id = po.chef_id`;

const toDTO = (r: ProjectRow): ProjectDTO => ({
  id: r.id,
  nom: r.nom,
  description: r.description,
  chef: { id: r.chef_id, prenom: r.chef_prenom, nom: r.chef_nom },
  dateDebut: r.date_debut,
  dateFin: r.date_fin,
  finDepassee: r.fin_depassee,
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

// 404 plutôt que 403 : on ne révèle pas l'existence du projet d'un autre chef.
export async function assertOwnProject(actor: AuthUser, projectId: string, db: Queryable = pool, lock = false): Promise<void> {
  if (actor.role !== 'CHEF_PROJET') throw forbidden();
  const { rows } = await db.query<{ chef_id: string }>(
    `SELECT chef_id FROM projects WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`,
    [projectId],
  );
  if (!rows[0] || rows[0].chef_id !== actor.id) throw notFound('Projet introuvable ou inaccessible.');
}

const fr = (iso: string) => iso.split('-').reverse().join('/');
const today = () => todayISO(config.APP_TIMEZONE);

// Bornes raisonnables : pas plus de 5 ans dans le passé pour le début ni dans
// l'avenir pour la fin (une année mal tapée est la cause la plus fréquente).
function assertProjectBounds(dateDebut: string, dateFin: string, check = { debut: true, fin: true }) {
  const t = today();
  const min = addYearsISO(t, -MAX_DEADLINE_YEARS);
  const max = addYearsISO(t, MAX_DEADLINE_YEARS);
  if (check.debut && dateDebut < min) {
    throw badRequest('La date de début est trop ancienne.', { dateDebut: `Vérifiez l'année : la date de début doit être au plus tôt le ${fr(min)}.` });
  }
  if (check.fin && dateFin > max) {
    throw badRequest('La date de fin est trop lointaine.', { dateFin: `Vérifiez l'année : la date de fin doit être au plus tard le ${fr(max)}.` });
  }
  if (dateFin < dateDebut) {
    throw badRequest('La période du projet est incohérente.', { dateFin: 'La date de fin doit être postérieure ou égale à la date de début.' });
  }
}

export async function createProject(actor: AuthUser, input: ProjectCreateInput): Promise<ProjectDTO> {
  if (actor.role !== 'CHEF_PROJET') throw forbidden('Seul un chef de projet peut créer un projet.');
  assertProjectBounds(input.dateDebut, input.dateFin);
  if (input.dateDebut < today()) {
    throw badRequest('Un nouveau projet ne peut pas commencer dans le passé.', {
      dateDebut: "La date de début doit être aujourd'hui ou une date future.",
    });
  }
  if (input.dateFin < today()) {
    throw badRequest('Un nouveau projet ne peut pas être déjà terminé.', {
      dateFin: "La date de fin ne peut pas être dans le passé. Choisissez aujourd'hui ou une date future.",
    });
  }
  const id = await withTransaction(async (db) => {
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO projects (nom, description, chef_id, date_debut, date_fin) VALUES ($1, $2, $3, $4, $5) RETURNING id',
      [input.nom, input.description, actor.id, input.dateDebut, input.dateFin],
    );
    await notifyAdmins(db, actor, {
      type: 'PROJET_CREE',
      projectId: rows[0]!.id,
      message: `${actor.prenom} ${actor.nom} a créé le projet « ${input.nom} » (du ${frDate(input.dateDebut)} au ${frDate(input.dateFin)}).`,
    });
    return rows[0]!.id;
  });
  return getProject(actor, id);
}

export async function updateProject(actor: AuthUser, id: string, input: ProjectUpdateInput): Promise<ProjectDTO> {
  await withTransaction(async (db) => {
    await assertOwnProject(actor, id, db, true);
    if (input.dateDebut !== undefined || input.dateFin !== undefined) {
      const { rows } = await db.query<{ date_debut: string; date_fin: string; min_d: string | null; max_d: string | null }>(
        `SELECT p.date_debut, p.date_fin, min(t.date_limite) AS min_d, max(t.date_limite) AS max_d
           FROM projects p LEFT JOIN tasks t ON t.project_id = p.id WHERE p.id = $1 GROUP BY p.id`,
        [id],
      );
      const cur = rows[0]!;
      const debut = input.dateDebut ?? cur.date_debut;
      const fin = input.dateFin ?? cur.date_fin;
      // Seules les dates modifiées sont soumises aux bornes (un vieux projet reste modifiable).
      assertProjectBounds(debut, fin, { debut: input.dateDebut !== undefined, fin: input.dateFin !== undefined });
      if (input.dateFin !== undefined && input.dateFin !== cur.date_fin && input.dateFin < today()) {
        throw badRequest('La nouvelle date de fin est déjà passée.', {
          dateFin: "Choisissez aujourd'hui ou une date future pour la fin du projet.",
        });
      }
      // La période doit toujours couvrir les dates limites des tâches existantes.
      if (cur.min_d && debut > cur.min_d) {
        throw badRequest('La période ne couvre plus toutes les tâches du projet.', {
          dateDebut: `Une tâche du projet a une date limite au ${fr(cur.min_d)} : la date de début doit être au plus tard ce jour-là.`,
        });
      }
      if (cur.max_d && fin < cur.max_d) {
        throw badRequest('La période ne couvre plus toutes les tâches du projet.', {
          dateFin: `Une tâche du projet a une date limite au ${fr(cur.max_d)} : la date de fin doit être au plus tôt ce jour-là (ou modifiez d’abord cette tâche).`,
        });
      }
    }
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
    if (input.dateDebut !== undefined) {
      params.push(input.dateDebut);
      sets.push(`date_debut = $${params.length}`);
    }
    if (input.dateFin !== undefined) {
      params.push(input.dateFin);
      sets.push(`date_fin = $${params.length}`);
    }
    params.push(id);
    await db.query(`UPDATE projects SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
  });
  return getProject(actor, id);
}

// RG-03 (modifiée à la demande du client) : on peut supprimer un projet vide
// ou terminé (toutes ses tâches terminées). Les tâches terminées partent avec lui.
export async function deleteProject(actor: AuthUser, id: string): Promise<void> {
  await withTransaction(async (db) => {
    await assertOwnProject(actor, id, db, true);
    // Verrou sur les tâches : aucune ne peut repasser « En cours » pendant la suppression.
    const { rows } = await db.query<{ statut: string }>('SELECT statut FROM tasks WHERE project_id = $1 FOR UPDATE', [id]);
    const enCours = rows.filter((t) => t.statut === 'EN_COURS').length;
    const nonCommencees = rows.filter((t) => t.statut === 'NON_COMMENCEE').length;
    if (enCours + nonCommencees > 0) {
      const parts = [];
      if (enCours) parts.push(`${enCours} en cours`);
      if (nonCommencees) parts.push(`${nonCommencees} non commencée${nonCommencees > 1 ? 's' : ''}`);
      throw conflict(
        'PROJECT_NOT_FINISHED',
        `Ce projet n’est pas terminé (tâches : ${parts.join(', ')}). Seul un projet terminé ou vide peut être supprimé.`,
        undefined,
        { totalTaches: rows.length, tachesEnCours: enCours, tachesNonCommencees: nonCommencees },
      );
    }
    const { rows: p } = await db.query<{ nom: string }>('SELECT nom FROM projects WHERE id = $1', [id]);
    await db.query('DELETE FROM tasks WHERE project_id = $1', [id]);
    await db.query('DELETE FROM projects WHERE id = $1', [id]);
    await notifyAdmins(db, actor, {
      type: 'PROJET_SUPPRIME',
      message: `${actor.prenom} ${actor.nom} a supprimé le projet « ${p[0]?.nom ?? ''} »${rows.length ? ` et ses ${rows.length} tâche${rows.length > 1 ? 's' : ''} terminée${rows.length > 1 ? 's' : ''}` : ''}.`,
    });
  });
}
