// Attachments and screenshots. Files go to disk (server/uploads), details go to Postgres.
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { need } from './auth.js';
import { fail, wrap } from './middleware.js';

const DIR = process.env.UPLOAD_DIR || fileURLToPath(new URL('../uploads', import.meta.url));
const INLINE = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
const OWNERS = { 'test-cases': ['test_case_id', 'tc.write'], 'test-steps': ['test_step_id', 'tc.write'],
  results: ['result_id', 'execute'], 'result-steps': ['result_step_id', 'execute'] };
const PERM_OF_COLUMN = { test_case_id: 'tc.write', test_step_id: 'tc.write', result_id: 'execute', result_step_id: 'execute' };

// Opened by <img> tags, which cannot send login headers, so no login check here.
export function fileDownload(router, { query }) {
  router.get('/attachments/:id', wrap(async (req, res) => {
    const { rows: [f] } = await query('SELECT * FROM attachments WHERE id=$1', [req.params.id]);
    if (!f) throw fail(404, 'Not found');
    const inline = INLINE.includes(f.mime_type);
    res.set({
      'Content-Type': inline ? f.mime_type : 'application/octet-stream',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.file_name)}`,
      'X-Content-Type-Options': 'nosniff',
    });
    res.sendFile(f.stored_name, { root: path.resolve(DIR) });
  }));
}

export function fileUpload(router, { query, tx }) {
  router.post('/:owner/:id/attachments', (req, res, next) => {
    const o = OWNERS[req.params.owner];
    if (!o) return next(fail(404, 'Not found'));
    need(o[1])(req, res, () => router.rawBody(req, res, next));
  }, wrap(async (req, res) => {
    const [column] = OWNERS[req.params.owner];
    if (!req.body?.length) throw fail(400, 'Empty file');
    const stored = randomUUID(); // never use the uploaded name as a path
    await mkdir(DIR, { recursive: true });
    await writeFile(path.join(DIR, stored), req.body);
    const row = await tx(req.user, async (c) => {
      let owner = req.params.id;
      if (column === 'result_step_id') { // id is "resultId:stepId"; the step row is created on first upload
        const [r, s] = req.params.id.split(':').map(Number);
        owner = (await c.query(`INSERT INTO result_steps (result_id, test_step_id) VALUES ($1,$2)
          ON CONFLICT (result_id, test_step_id) DO UPDATE SET test_step_id=EXCLUDED.test_step_id RETURNING id`, [r, s])).rows[0].id;
      }
      return (await c.query(`INSERT INTO attachments (${column}, file_name, stored_name, mime_type, size_bytes)
        VALUES ($1,$2,$3,$4,$5) RETURNING id`, [owner, String(req.query.name || 'file').slice(0, 200), stored,
        String(req.query.type || 'application/octet-stream'), req.body.length])).rows[0];
    });
    res.status(201).json(row);
  }));

  router.delete('/attachments/:id', wrap(async (req, res) => {
    const { rows: [f] } = await query('SELECT * FROM attachments WHERE id=$1', [req.params.id]);
    if (!f) return res.json({ ok: true });
    const column = Object.keys(PERM_OF_COLUMN).find((k) => f[k] != null);
    await new Promise((ok, no) => need(PERM_OF_COLUMN[column])(req, res, (e) => (e ? no(e) : ok())));
    await query('DELETE FROM attachments WHERE id=$1', [f.id], req.user);
    await unlink(path.join(DIR, f.stored_name)).catch(() => {});
    res.json({ ok: true });
  }));
}
