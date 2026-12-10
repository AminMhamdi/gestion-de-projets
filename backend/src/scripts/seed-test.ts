/**
 * Jeu de données d'ESSAI complet, pour tester l'application à la main :
 * 1 administrateur, 4 chefs de projet, 18 employés (noms arabes courants,
 * personnes fictives), 8 projets dans tous les états et 48 tâches
 * couvrant chaque cas (en retard, échéance proche, terminées, non assignées…).
 * Les adresses se terminent par @essai.local : elles ne sont pas réelles.
 *
 * Usage :
 *   npm run db:seed-test            (base vide uniquement)
 *   npm run db:seed-test -- --reset (EFFACE toutes les données puis recharge)
 * Refuse de s'exécuter en production.
 */
import { config } from '../config.js';
import { pool, withTransaction } from '../db/pool.js';
import { hashPassword } from '../lib/password.js';

const PASSWORD = 'Essai2026!';
const reset = process.argv.includes('--reset');

if (config.NODE_ENV === 'production') {
  console.error('Refusé : le jeu de données d’essai ne doit pas être chargé en production.');
  process.exit(1);
}
const existing = await pool.query<{ n: number }>('SELECT (SELECT count(*) FROM projects) + (SELECT count(*) FROM users) AS n');
if (Number(existing.rows[0]!.n) > 0 && !reset) {
  console.error('Refusé : la base contient déjà des données.');
  console.error('Pour tout effacer et charger le jeu d’essai : npm run db:seed-test -- --reset');
  await pool.end();
  process.exit(1);
}

type Role = 'ADMIN' | 'CHEF_PROJET' | 'EMPLOYE';
const people: { prenom: string; nom: string; role: Role }[] = [
  { prenom: 'Mohamed Ali', nom: 'Ben Ammar', role: 'ADMIN' },
  // Chefs de projet
  { prenom: 'Leïla', nom: 'Ben Salah', role: 'CHEF_PROJET' },
  { prenom: 'Karim', nom: 'Jaziri', role: 'CHEF_PROJET' },
  { prenom: 'Fatma', nom: 'Bouaziz', role: 'CHEF_PROJET' },
  { prenom: 'Hichem', nom: 'Kammoun', role: 'CHEF_PROJET' },
  // Employés
  { prenom: 'Sami', nom: 'Trabelsi', role: 'EMPLOYE' },
  { prenom: 'Ines', nom: 'Gharbi', role: 'EMPLOYE' },
  { prenom: 'Youssef', nom: 'Mansouri', role: 'EMPLOYE' },
  { prenom: 'Nour', nom: 'Haddad', role: 'EMPLOYE' },
  { prenom: 'Ahmed', nom: 'Chaabane', role: 'EMPLOYE' },
  { prenom: 'Mariem', nom: 'Jlassi', role: 'EMPLOYE' },
  { prenom: 'Hamza', nom: 'Khelifi', role: 'EMPLOYE' },
  { prenom: 'Amira', nom: 'Dridi', role: 'EMPLOYE' },
  { prenom: 'Oussama', nom: 'Saidi', role: 'EMPLOYE' },
  { prenom: 'Rania', nom: 'Hammami', role: 'EMPLOYE' },
  { prenom: 'Bilel', nom: 'Ayari', role: 'EMPLOYE' },
  { prenom: 'Sarra', nom: 'Mejri', role: 'EMPLOYE' },
  { prenom: 'Wassim', nom: 'Belhaj', role: 'EMPLOYE' },
  { prenom: 'Yasmine', nom: 'Zouari', role: 'EMPLOYE' },
  { prenom: 'Mehdi', nom: 'Feki', role: 'EMPLOYE' },
  { prenom: 'Salma', nom: 'Rekik', role: 'EMPLOYE' },
  { prenom: 'Aymen', nom: 'Ferchichi', role: 'EMPLOYE' },
  { prenom: 'Khadija', nom: 'Masmoudi', role: 'EMPLOYE' }, // aucune tâche : suppression sans conséquence
];

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z]+/g, '');
const emailOf = (p: { prenom: string; nom: string }) => `${slug(p.prenom)}.${slug(p.nom)}@essai.local`;

type S = 'NON_COMMENCEE' | 'EN_COURS' | 'TERMINEE';
type P = 'HAUTE' | 'MOYENNE' | 'FAIBLE';
/** [titre, statut, priorité, jours par rapport à aujourd'hui, employé (nom) ou null] */
type T = [string, S, P, number, string | null];

const projects: { nom: string; description: string; chef: string; tasks: T[] }[] = [
  {
    nom: 'Refonte du site vitrine',
    description: 'Nouvelle charte graphique, migration du contenu et optimisation du référencement.',
    chef: 'Ben Salah',
    tasks: [
      ['Valider la maquette de la page d’accueil', 'TERMINEE', 'HAUTE', -18, 'Trabelsi'],
      ['Intégrer la nouvelle charte graphique', 'EN_COURS', 'HAUTE', 4, 'Trabelsi'],
      ['Migrer les articles du blog', 'EN_COURS', 'MOYENNE', -3, 'Gharbi'],
      ['Optimiser les images du site', 'NON_COMMENCEE', 'FAIBLE', 1, 'Gharbi'],
      ['Rédiger les mentions légales', 'NON_COMMENCEE', 'FAIBLE', 20, null],
      ['Configurer le suivi des visites', 'NON_COMMENCEE', 'MOYENNE', 0, 'Chaabane'],
      ['Tester l’affichage sur les navigateurs', 'NON_COMMENCEE', 'MOYENNE', 9, 'Jlassi'],
      ['Mettre en place les redirections', 'TERMINEE', 'HAUTE', -6, 'Chaabane'],
      ['Corriger les liens cassés', 'EN_COURS', 'FAIBLE', 2, 'Jlassi'],
      ['Préparer la mise en ligne', 'NON_COMMENCEE', 'HAUTE', 25, null],
    ],
  },
  {
    nom: 'Déploiement ERP interne',
    description: 'Paramétrage des modules achats, stocks et comptabilité.',
    chef: 'Ben Salah',
    tasks: [
      ['Recueillir les besoins du service achats', 'TERMINEE', 'HAUTE', -40, 'Mansouri'],
      ['Paramétrer le module stocks', 'TERMINEE', 'MOYENNE', -25, 'Mansouri'],
      ['Importer le catalogue des articles', 'TERMINEE', 'MOYENNE', -15, 'Khelifi'],
      ['Former les magasiniers', 'TERMINEE', 'FAIBLE', -8, 'Dridi'],
      ['Valider le circuit des bons de commande', 'TERMINEE', 'HAUTE', -2, 'Khelifi'],
    ],
  },
  {
    nom: 'Application de réservation de salles',
    description: 'Application web pour réserver les salles de réunion et le matériel.',
    chef: 'Jaziri',
    tasks: [
      ['Modéliser la base de données', 'TERMINEE', 'HAUTE', -12, 'Haddad'],
      ['Concevoir le parcours de réservation', 'EN_COURS', 'HAUTE', 3, 'Saidi'],
      ['Développer le calendrier des salles', 'EN_COURS', 'HAUTE', 6, 'Haddad'],
      ['Gérer les conflits de réservation', 'NON_COMMENCEE', 'HAUTE', 10, 'Saidi'],
      ['Envoyer une confirmation de réservation', 'NON_COMMENCEE', 'MOYENNE', 14, 'Hammami'],
      ['Préparer l’environnement de recette', 'NON_COMMENCEE', 'FAIBLE', -1, 'Hammami'],
      ['Rédiger le guide d’utilisation', 'NON_COMMENCEE', 'FAIBLE', 30, null],
      ['Tester les droits d’accès', 'EN_COURS', 'MOYENNE', -4, 'Ayari'],
      ['Corriger les anomalies de recette', 'NON_COMMENCEE', 'MOYENNE', 18, 'Ayari'],
    ],
  },
  {
    nom: 'Migration de la messagerie',
    description: 'Passage de l’ancienne messagerie vers la nouvelle plateforme collaborative.',
    chef: 'Jaziri',
    tasks: [
      ['Inventorier les boîtes aux lettres', 'NON_COMMENCEE', 'HAUTE', 5, 'Mejri'],
      ['Planifier la bascule', 'NON_COMMENCEE', 'HAUTE', 12, 'Belhaj'],
      ['Préparer la communication aux utilisateurs', 'NON_COMMENCEE', 'MOYENNE', 15, 'Mejri'],
      ['Tester la migration sur un service pilote', 'NON_COMMENCEE', 'MOYENNE', 21, 'Belhaj'],
    ],
  },
  {
    nom: 'Tableau de bord commercial',
    description: 'Indicateurs de ventes mensuels pour la direction commerciale.',
    chef: 'Bouaziz',
    tasks: [
      ['Définir les indicateurs avec la direction', 'TERMINEE', 'HAUTE', -20, 'Zouari'],
      ['Extraire les données de ventes', 'TERMINEE', 'HAUTE', -10, 'Feki'],
      ['Nettoyer les données clients', 'EN_COURS', 'MOYENNE', -5, 'Feki'],
      ['Construire les graphiques', 'EN_COURS', 'MOYENNE', 2, 'Zouari'],
      ['Automatiser la mise à jour mensuelle', 'NON_COMMENCEE', 'FAIBLE', 28, 'Rekik'],
      ['Présenter le tableau de bord', 'NON_COMMENCEE', 'HAUTE', 35, null],
      ['Vérifier la cohérence des chiffres', 'NON_COMMENCEE', 'HAUTE', 1, 'Rekik'],
    ],
  },
  {
    nom: 'Sécurité du réseau',
    description: 'Audit et renforcement de la sécurité du réseau de l’entreprise.',
    chef: 'Bouaziz',
    tasks: [
      ['Cartographier les équipements réseau', 'TERMINEE', 'HAUTE', -30, 'Ferchichi'],
      ['Mettre à jour les pare-feu', 'EN_COURS', 'HAUTE', -7, 'Ferchichi'],
      ['Activer la double authentification', 'EN_COURS', 'HAUTE', 0, 'Chaabane'],
      ['Sensibiliser le personnel au hameçonnage', 'NON_COMMENCEE', 'MOYENNE', 16, 'Dridi'],
      ['Tester la restauration des sauvegardes', 'NON_COMMENCEE', 'HAUTE', 8, 'Khelifi'],
      ['Rédiger la politique de mots de passe', 'TERMINEE', 'MOYENNE', -14, 'Jlassi'],
    ],
  },
  {
    nom: 'Application mobile RH',
    description: 'Demandes de congés et consultation des fiches de paie.',
    chef: 'Kammoun',
    tasks: [
      ['Recueillir les besoins des ressources humaines', 'TERMINEE', 'HAUTE', -22, 'Saidi'],
      ['Concevoir les écrans de demande de congé', 'EN_COURS', 'MOYENNE', 7, 'Hammami'],
      ['Développer le circuit de validation', 'NON_COMMENCEE', 'HAUTE', 13, 'Trabelsi'],
      ['Sécuriser l’accès aux fiches de paie', 'NON_COMMENCEE', 'HAUTE', 19, 'Ayari'],
      ['Tester avec un groupe pilote', 'NON_COMMENCEE', 'MOYENNE', 40, null],
      ['Corriger l’affichage des soldes de congés', 'EN_COURS', 'FAIBLE', -2, 'Gharbi'],
      ['Préparer la publication interne', 'NON_COMMENCEE', 'FAIBLE', 45, null],
    ],
  },
  {
    nom: 'Archivage numérique',
    description: 'Numérisation et classement des archives administratives (projet sans tâche pour l’instant).',
    chef: 'Kammoun',
    tasks: [],
  },
];

const hash = await hashPassword(PASSWORD);

await withTransaction(async (db) => {
  if (reset) await db.query('TRUNCATE task_history, tasks, projects, users RESTART IDENTITY CASCADE');
  const idByNom: Record<string, string> = {};
  const nameById: Record<string, string> = {};
  for (const p of people) {
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO users (prenom, nom, email, password_hash, role, created_at)
       VALUES ($1, $2, $3, $4, $5, now() - interval '60 days') RETURNING id`,
      [p.prenom, p.nom, emailOf(p), hash, p.role],
    );
    idByNom[p.nom] = rows[0]!.id;
    nameById[rows[0]!.id] = `${p.prenom} ${p.nom}`;
  }
  const history = async (taskId: string, authorId: string, action: string, changes: unknown[], daysAgo: number) =>
    db.query(
      `INSERT INTO task_history (task_id, auteur_id, auteur_label, action, changements, created_at)
       VALUES ($1, $2, $3, $4, $5::jsonb, now() - make_interval(days => $6::int))`,
      [taskId, authorId, nameById[authorId], action, JSON.stringify(changes), daysAgo],
    );

  for (const [i, p] of projects.entries()) {
    const chefId = idByNom[p.chef]!;
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO projects (nom, description, chef_id, created_at) VALUES ($1, $2, $3, now() - make_interval(days => $4::int)) RETURNING id`,
      [p.nom, p.description, chefId, 50 - i * 3],
    );
    const projectId = rows[0]!.id;
    for (const [titre, statut, priorite, days, assignee] of p.tasks) {
      const assigneeId = assignee ? idByNom[assignee]! : null;
      const created = Math.max(3, 45 - i * 4);
      const t = await db.query<{ id: string; date_limite: string }>(
        `INSERT INTO tasks (project_id, titre, statut, priorite, date_limite, assignee_id, created_at)
         VALUES ($1, $2, $3, $4, CURRENT_DATE + $5::int, $6, now() - make_interval(days => $7::int))
         RETURNING id, to_char(date_limite, 'YYYY-MM-DD') AS date_limite`,
        [projectId, titre, statut, priorite, days, assigneeId, created],
      );
      const taskId = t.rows[0]!.id;
      // Historique cohérent avec l'état actuel : création par le chef, puis changements de statut par l'employé.
      await history(taskId, chefId, 'CREATION', [
        { champ: 'statut', avant: null, apres: 'NON_COMMENCEE' },
        { champ: 'priorite', avant: null, apres: priorite },
        { champ: 'dateLimite', avant: null, apres: t.rows[0]!.date_limite },
        { champ: 'assignee', avant: null, apres: assigneeId ? nameById[assigneeId] : null },
      ], created);
      const actor = assigneeId ?? chefId;
      if (statut !== 'NON_COMMENCEE') {
        await history(taskId, actor, 'STATUT', [{ champ: 'statut', avant: 'NON_COMMENCEE', apres: 'EN_COURS' }], Math.max(1, Math.floor(created / 2)));
      }
      if (statut === 'TERMINEE') {
        await history(taskId, actor, 'STATUT', [{ champ: 'statut', avant: 'EN_COURS', apres: 'TERMINEE' }], Math.max(0, Math.floor(created / 4)));
      }
    }
  }
});

const counts = await pool.query<{ u: number; p: number; t: number; r: number; s: number }>(`
  SELECT (SELECT count(*) FROM users)::int AS u, (SELECT count(*) FROM projects)::int AS p, (SELECT count(*) FROM tasks)::int AS t,
         (SELECT count(*) FROM tasks WHERE statut <> 'TERMINEE' AND date_limite < CURRENT_DATE)::int AS r,
         (SELECT count(*) FROM tasks WHERE statut <> 'TERMINEE' AND date_limite BETWEEN CURRENT_DATE AND CURRENT_DATE + 2)::int AS s`);
const c = counts.rows[0]!;
console.log(`Jeu d’essai chargé : ${c.u} comptes, ${c.p} projets, ${c.t} tâches (${c.r} en retard, ${c.s} à échéance proche).`);
console.log(`Mot de passe de tous les comptes : ${PASSWORD}`);
console.log('Comptes :');
for (const p of people) console.log(`  ${p.role.padEnd(12)} ${`${p.prenom} ${p.nom}`.padEnd(24)} ${emailOf(p)}`);
await pool.end();
