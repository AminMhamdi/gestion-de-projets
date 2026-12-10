import { config } from '../config.js';
import { pool, withTransaction } from '../db/pool.js';
import { hashPassword } from '../lib/password.js';

const DEMO_PASSWORD = 'Demo2026!';

if (config.NODE_ENV === 'production') {
  console.error('Refusé : le jeu de données de test ne doit pas être chargé en production.');
  process.exit(1);
}
const existing = await pool.query<{ n: number }>('SELECT count(*)::int AS n FROM projects');
if (existing.rows[0]!.n > 0) {
  console.error('Refusé : la base contient déjà des projets. Utilisez une base vide pour la démonstration.');
  await pool.end();
  process.exit(1);
}

const hash = await hashPassword(DEMO_PASSWORD);
const people = [
  { key: 'admin', prenom: 'Admin', nom: 'Démo', role: 'ADMIN' },
  { key: 'chef1', prenom: 'Leïla', nom: 'Ben Salah', role: 'CHEF_PROJET' },
  { key: 'chef2', prenom: 'Karim', nom: 'Jaziri', role: 'CHEF_PROJET' },
  { key: 'emp1', prenom: 'Sami', nom: 'Trabelsi', role: 'EMPLOYE' },
  { key: 'emp2', prenom: 'Ines', nom: 'Gharbi', role: 'EMPLOYE' },
  { key: 'emp3', prenom: 'Youssef', nom: 'Mansouri', role: 'EMPLOYE' },
  { key: 'emp4', prenom: 'Nour', nom: 'Haddad', role: 'EMPLOYE' },
] as const;

// Dates relatives à aujourd'hui (dans le fuseau de l'application).
const d = (days: number) => `(CURRENT_DATE + ${Number(days)})`;

await withTransaction(async (db) => {
  const ids: Record<string, string> = {};
  for (const p of people) {
    const { rows } = await db.query<{ id: string }>(
      `INSERT INTO users (prenom, nom, email, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (lower(email)) DO UPDATE SET prenom = EXCLUDED.prenom RETURNING id`,
      [p.prenom, p.nom, `${p.key}@demo.local`, hash, p.role],
    );
    ids[p.key] = rows[0]!.id;
  }
  const projects = [
    { key: 'site', nom: 'Refonte du site vitrine', description: 'Nouvelle charte graphique et migration du contenu.', chef: 'chef1' },
    { key: 'erp', nom: 'Déploiement ERP interne', description: 'Paramétrage des modules achats et stocks.', chef: 'chef1' },
    { key: 'app', nom: 'Application de réservation', description: 'Application web de réservation de salles.', chef: 'chef2' },
  ];
  const pid: Record<string, string> = {};
  for (const p of projects) {
    const { rows } = await db.query<{ id: string }>(
      'INSERT INTO projects (nom, description, chef_id) VALUES ($1, $2, $3) RETURNING id',
      [p.nom, p.description, ids[p.chef]],
    );
    pid[p.key] = rows[0]!.id;
  }
  const tasks: [string, string, string, string, number, string | null][] = [
    ['site', 'Valider la maquette de la page d’accueil', 'TERMINEE', 'HAUTE', -10, 'emp1'],
    ['site', 'Intégrer la nouvelle charte graphique', 'EN_COURS', 'HAUTE', 4, 'emp1'],
    ['site', 'Migrer les articles du blog', 'EN_COURS', 'MOYENNE', -2, 'emp2'],
    ['site', 'Rédiger les mentions légales', 'NON_COMMENCEE', 'FAIBLE', 15, null],
    ['erp', 'Recueillir les besoins du service achats', 'TERMINEE', 'HAUTE', -20, 'emp3'],
    ['erp', 'Paramétrer le module stocks', 'TERMINEE', 'MOYENNE', -5, 'emp3'],
    ['app', 'Modéliser la base de données', 'NON_COMMENCEE', 'HAUTE', 7, 'emp4'],
    ['app', 'Concevoir le parcours de réservation', 'NON_COMMENCEE', 'MOYENNE', 12, 'emp2'],
    ['app', 'Préparer l’environnement de recette', 'NON_COMMENCEE', 'FAIBLE', -1, 'emp4'],
  ];
  for (const [p, titre, statut, priorite, days, assignee] of tasks) {
    await db.query(
      `INSERT INTO tasks (project_id, titre, statut, priorite, date_limite, assignee_id)
       VALUES ($1, $2, $3, $4, ${d(days)}, $5)`,
      [pid[p], titre, statut, priorite, assignee ? ids[assignee] : null],
    );
  }
  // Période de chaque projet : elle couvre toutes ses tâches (début avant la
  // première date limite, fin une semaine après la dernière).
  await db.query(`
    UPDATE projects p
       SET date_debut = LEAST(p.created_at::date, COALESCE(t.min_d, p.created_at::date)) - 7,
           date_fin   = COALESCE(t.max_d + 7, p.created_at::date + 90)
      FROM (SELECT p2.id, min(t2.date_limite) AS min_d, max(t2.date_limite) AS max_d
              FROM projects p2 LEFT JOIN tasks t2 ON t2.project_id = p2.id GROUP BY p2.id) t
     WHERE t.id = p.id`);
});

console.log('Jeu de données de TEST chargé.');
console.log(`Comptes (mot de passe commun : ${DEMO_PASSWORD}) :`);
for (const p of people) console.log(`  ${p.role.padEnd(12)} ${p.key}@demo.local`);
await pool.end();
