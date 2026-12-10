/** Recrée un schéma vierge dans la base de test puis applique les migrations. */
import pg from 'pg';

export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/gestion_projets_test';
  const admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await admin.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await admin.end();
  process.env.DATABASE_URL = url;
  process.env.JWT_SECRET ??= 'secret-de-test-uniquement-0123456789-abcdefghijkl';
  const { pool } = await import('../src/db/pool.js');
  const { runMigrations } = await import('../src/db/migrate.js');
  await runMigrations(pool);
  await pool.end();
}
