import './env.js';
import pg from 'pg';
import { readdir, readFile } from 'node:fs/promises';

const e = process.env;
const conn = { host: e.PGHOST || 'localhost', port: Number(e.PGPORT || 5433), user: e.PGUSER || 'postgres', password: e.PGPASSWORD || 'postgres' };
export const DB_NAME = e.PGDATABASE || 'testdeck';
export const describeConnection = () => `${conn.user}@${conn.host}:${conn.port}/${DB_NAME}`;
const pool = new pg.Pool({ ...conn, database: DB_NAME });

// Every statement runs in a transaction that records the user id for the audit tables.
export async function tx(user, fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    await c.query("SELECT set_config('app.user', $1, true)", [user || 'system']);
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (err) {
    await c.query('ROLLBACK').catch(() => {});
    throw err;
  } finally { c.release(); }
}
export const query = (sql, params, user) => tx(user, (c) => c.query(sql, params));

export async function ensureDatabase() {
  if (!/^[A-Za-z0-9_]+$/.test(DB_NAME)) throw new Error('PGDATABASE may only contain letters, digits and _');
  const admin = new pg.Client({ ...conn, database: 'postgres' });
  await admin.connect();
  try {
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname=$1', [DB_NAME]);
    if (!rowCount) { await admin.query(`CREATE DATABASE "${DB_NAME}"`); console.log(`Created database ${DB_NAME}`); }
  } finally { await admin.end(); }
}

// Runs db/migrations/*.sql once each, in name order. Add a new file to change the schema.
export async function migrate() {
  const old = await pool.query("SELECT 1 FROM information_schema.columns WHERE table_name='test_cases' AND column_name='steps'");
  if (old.rowCount) throw new Error(`Database "${DB_NAME}" holds the old v0.1 tables. Set PGDATABASE to a new name in server/.env (for example testdeck2).`);
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())');
  const dir = new URL('../../db/migrations/', import.meta.url);
  for (const file of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
    if ((await pool.query('SELECT 1 FROM schema_migrations WHERE name=$1', [file])).rowCount) continue;
    await tx('migration', async (c) => {
      await c.query(await readFile(new URL(file, dir), 'utf8'));
      await c.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    });
    console.log(`Applied ${file}`);
  }
}
export const run = async (sqlText) => tx('seed', (c) => c.query(sqlText));
