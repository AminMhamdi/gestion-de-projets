import { pool } from '../db/pool.js';
import { runMigrations } from '../db/migrate.js';

const applied = await runMigrations(pool, console.log);
console.log(applied.length ? `${applied.length} migration(s) appliquée(s).` : 'Base déjà à jour.');
await pool.end();
