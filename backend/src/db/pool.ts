import pg from 'pg';
import { config } from '../config.js';

// Les colonnes DATE restent des chaînes AAAA-MM-JJ (pas de décalage de fuseau).
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);

export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30_000,
  // CURRENT_DATE (calcul des retards) suit le fuseau de l'application.
  options: `-c timezone=${config.APP_TIMEZONE}`,
});

export type Queryable = Pick<pg.PoolClient, 'query'>;

export async function withTransaction<T>(fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw err;
  } finally {
    client.release();
  }
}
