/**
 * Tableau de bord (§5) : total des projets, tâches terminées, en cours,
 * non commencées et en retard. Périmètre global (admin) ou limité aux
 * projets du chef. Toutes les valeurs viennent de la base, rien n'est estimé.
 */
import type { DashboardDTO, ProjectStatus, TaskPriority } from '@gp/shared';
import { DUE_SOON_DAYS } from '@gp/shared';
import { pool } from '../../db/pool.js';
import { forbidden } from '../../lib/errors.js';
import { projectScope } from '../../lib/scope.js';
import type { AuthUser } from '../../middleware/auth.js';

export async function getDashboard(actor: AuthUser): Promise<DashboardDTO> {
  if (actor.role === 'EMPLOYE') throw forbidden();
  const params: unknown[] = [];
  const scope = projectScope(actor, 'po', params);

  const projects = await pool.query<{ id: string; nom: string; statut: ProjectStatus; avancement: number; total_taches: number; taches_en_retard: number }>(
    `SELECT id, nom, statut, avancement, total_taches, taches_en_retard
       FROM project_overview po WHERE ${scope} ORDER BY lower(nom)`,
    params,
  );
  const tasks = await pool.query<{
    non_commencees: number; en_cours: number; terminees: number; en_retard: number; total: number; echeance_proche: number;
    faible: number; moyenne: number; haute: number;
  }>(
    `SELECT count(t.id)::int AS total,
            count(t.id) FILTER (WHERE t.statut = 'NON_COMMENCEE')::int AS non_commencees,
            count(t.id) FILTER (WHERE t.statut = 'EN_COURS')::int AS en_cours,
            count(t.id) FILTER (WHERE t.statut = 'TERMINEE')::int AS terminees,
            count(t.id) FILTER (WHERE t.statut <> 'TERMINEE' AND t.date_limite < CURRENT_DATE)::int AS en_retard,
            count(t.id) FILTER (WHERE t.statut <> 'TERMINEE' AND t.date_limite >= CURRENT_DATE
                                  AND t.date_limite < CURRENT_DATE + ${Number(DUE_SOON_DAYS) | 0})::int AS echeance_proche,
            count(t.id) FILTER (WHERE t.priorite = 'FAIBLE')::int AS faible,
            count(t.id) FILTER (WHERE t.priorite = 'MOYENNE')::int AS moyenne,
            count(t.id) FILTER (WHERE t.priorite = 'HAUTE')::int AS haute
       FROM tasks t JOIN projects po ON po.id = t.project_id
      WHERE ${scope}`,
    params,
  );
  const t = tasks.rows[0]!;

  // Charge par employé : tous les employés, avec leurs tâches dans le périmètre de l'utilisateur.
  const load = await pool.query<{ id: string; prenom: string; nom: string; nc: number; ec: number; te: number; er: number }>(
    `SELECT u.id, u.prenom, u.nom,
            count(t.id) FILTER (WHERE t.statut = 'NON_COMMENCEE')::int AS nc,
            count(t.id) FILTER (WHERE t.statut = 'EN_COURS')::int AS ec,
            count(t.id) FILTER (WHERE t.statut = 'TERMINEE')::int AS te,
            count(t.id) FILTER (WHERE t.statut <> 'TERMINEE' AND t.date_limite < CURRENT_DATE)::int AS er
       FROM users u
       LEFT JOIN (tasks t JOIN projects po ON po.id = t.project_id AND ${scope}) ON t.assignee_id = u.id
      WHERE u.role = 'EMPLOYE'
      GROUP BY u.id
      ORDER BY count(t.id) FILTER (WHERE t.statut <> 'TERMINEE') DESC, lower(u.nom), lower(u.prenom)
      LIMIT 50`,
    params,
  );
  const projetsParStatut: Record<ProjectStatus, number> = { NON_COMMENCE: 0, EN_COURS: 0, TERMINE: 0 };
  for (const p of projects.rows) projetsParStatut[p.statut] += 1;
  const tachesParPriorite: Record<TaskPriority, number> = { FAIBLE: t.faible, MOYENNE: t.moyenne, HAUTE: t.haute };

  return {
    perimetre: actor.role === 'ADMIN' ? 'GLOBAL' : 'CHEF',
    totalProjets: projects.rows.length,
    projetsParStatut,
    totalTaches: t.total,
    tachesNonCommencees: t.non_commencees,
    tachesEnCours: t.en_cours,
    tachesTerminees: t.terminees,
    tachesEnRetard: t.en_retard,
    tachesEcheanceProche: t.echeance_proche,
    chargeParEmploye: load.rows.map((r) => ({ id: r.id, prenom: r.prenom, nom: r.nom, nonCommencees: r.nc, enCours: r.ec, terminees: r.te, enRetard: r.er })),
    tachesParPriorite,
    avancementParProjet: projects.rows.map((p) => ({
      id: p.id, nom: p.nom, avancement: p.avancement, totalTaches: p.total_taches, enRetard: p.taches_en_retard,
    })),
  };
}
