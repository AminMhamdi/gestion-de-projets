/**
 * Lancé automatiquement avant `npm run dev` (script « predev »).
 * 1. Crée backend/.env à partir de backend/.env.example s'il n'existe pas,
 *    avec un JWT_SECRET aléatoire.
 * 2. Démarre PostgreSQL avec Docker (si Docker est disponible) et attend qu'il soit prêt.
 * 3. Applique les migrations (sans effet si la base est déjà à jour).
 * Ne charge jamais de données de démonstration : utilisez `npm run db:seed-demo`.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const envFile = join(root, 'backend', '.env');
const exampleFile = join(root, 'backend', '.env.example');
const isWindows = process.platform === 'win32';

function run(cmd, args) {
  return spawnSync(cmd, args, { cwd: root, stdio: 'inherit', shell: isWindows });
}

// 1. Fichier .env
if (!existsSync(envFile)) {
  const secret = randomBytes(48).toString('base64url');
  const content = readFileSync(exampleFile, 'utf8').replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${secret}`);
  writeFileSync(envFile, content);
  console.log('[préparation] backend/.env créé avec un JWT_SECRET aléatoire.');
}

// 2. PostgreSQL avec Docker (facultatif : une base PostgreSQL locale convient aussi)
let dockerProblem = '';
const docker = spawnSync('docker', ['--version'], { stdio: 'ignore', shell: isWindows });
if (docker.status === 0) {
  console.log('[préparation] Démarrage de PostgreSQL (Docker)…');
  const up = run('docker', ['compose', 'up', '-d', '--wait']);
  if (up.status !== 0) {
    dockerProblem =
      '  - Docker n’a pas pu démarrer PostgreSQL : vérifiez que Docker Desktop est lancé (« Engine running »).\n' +
      '  - Si le port 5432 est déjà pris par un autre PostgreSQL, arrêtez-le ou utilisez-le dans DATABASE_URL.\n';
    console.log('[préparation] Docker indisponible : essai avec la base indiquée dans backend/.env.');
  }
} else {
  console.log('[préparation] Docker introuvable : utilisation de la base indiquée dans backend/.env.');
}

// 3. Migrations
let migrate = run('npm', ['run', 'db:migrate', '-w', '@gp/backend']);
for (let attempt = 1; migrate.status !== 0 && attempt <= 3; attempt++) {
  console.log(`[préparation] Base pas encore prête, nouvel essai dans 3 s (${attempt}/3)…`);
  await new Promise((r) => setTimeout(r, 3000));
  migrate = run('npm', ['run', 'db:migrate', '-w', '@gp/backend']);
}
if (migrate.status !== 0) {
  console.error('\n[préparation] Impossible de préparer la base de données.\n' + dockerProblem + '  - Vérifiez DATABASE_URL dans backend/.env.\n');
  process.exit(1);
}
