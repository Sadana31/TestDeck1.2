import './env.js';
import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describeConnection, ensureDatabase, migrate, query, tx } from './db.js';
import { errorHandler, logger } from './middleware.js';
import { privateRoutes, publicRoutes } from './routes.js';
import { fileDownload, fileUpload } from './files.js';

try {
  await ensureDatabase();
  await migrate();
} catch (e) {
  console.error(`\nCannot start: ${e.code === '28P01' ? 'wrong PostgreSQL password' : e.code === 'ECONNREFUSED' ? 'PostgreSQL is not running on that host and port' : e.message}`);
  console.error(`Tried ${describeConnection()}. Check server/.env (copy .env.example to .env).\n`);
  process.exit(1);
}

const app = express();
const api = express.Router();
api.rawBody = express.raw({ type: '*/*', limit: '10mb' });
const deps = { query, tx };

app.use(logger);
app.use(express.json({ limit: '2mb' }));
publicRoutes(api, deps);
fileDownload(api, deps);
privateRoutes(api, deps);
fileUpload(api, deps);
app.use('/api', api);
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use(errorHandler);

// After "npm run build" in client/, the API also serves the screens (one process, one port).
const dist = fileURLToPath(new URL('../../client/dist', import.meta.url));
if (existsSync(dist)) {
  app.use(express.static(dist));
  app.get('*', (req, res) => res.sendFile('index.html', { root: dist }));
}

const port = process.env.PORT || 4000;
// Localhost only: the login is a dummy. Do not expose this to a network.
app.listen(port, '127.0.0.1', () => console.log(`API on http://localhost:${port}  (database ${describeConnection()})`));
