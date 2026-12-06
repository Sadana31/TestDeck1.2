import './env.js';
import { readFile } from 'node:fs/promises';
import { ensureDatabase, migrate, query, run } from './db.js';

await ensureDatabase();
await migrate();
const { rows } = await query('SELECT count(*)::int AS n FROM test_cases');
if (rows[0].n && !process.argv.includes('--force')) {
  console.log('Test cases already exist, so nothing was added. Use "npm run seed -- --force" to add the samples anyway.');
} else {
  await run(await readFile(new URL('../../db/seed.sql', import.meta.url), 'utf8'));
  console.log('Sample data added.');
}
process.exit(0);
