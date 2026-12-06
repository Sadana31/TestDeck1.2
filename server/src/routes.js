import { auth, need, permsOf, ROLES, validUser } from './auth.js';
import { fail, stats, wrap } from './middleware.js';
import { buildWorkbook, casesToRows, readRows, rowsToCases } from './excel.js';

// Cycle status is derived from its results, so it can never drift out of sync.
const CYCLES = `
  SELECT c.id, c.sprint_id, c.cycle_no, c.created_at, s.name AS sprint,
    count(r.id)::int AS total,
    count(*) FILTER (WHERE r.status='Pass')::int AS pass,
    count(*) FILTER (WHERE r.status='Fail')::int AS fail,
    count(*) FILTER (WHERE r.status='Blocked')::int AS blocked,
    count(*) FILTER (WHERE r.status='Running')::int AS running,
    count(*) FILTER (WHERE r.status='Not Run')::int AS not_run,
    CASE WHEN count(*) FILTER (WHERE r.status <> 'Not Run') = 0 THEN 'Not Started'
         WHEN count(*) FILTER (WHERE r.status IN ('Not Run','Running')) = 0 THEN 'Completed'
         ELSE 'In Progress' END AS status
  FROM cycles c JOIN sprints s ON s.id=c.sprint_id LEFT JOIN results r ON r.cycle_id=c.id`;
const GROUP = ' GROUP BY c.id, s.name ORDER BY c.id DESC';

const TEST_CASES = `
  SELECT t.id, t.tc_code, t.application_id, t.module_id, t.description, t.expected_result, t.status,
    t.created_by, t.updated_at, a.name AS application,
    coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'action',s.action,'expected',s.expected) ORDER BY s.position)
              FROM test_steps s WHERE s.test_case_id=t.id), '[]'::jsonb) AS steps,
    (SELECT count(*)::int FROM attachments x WHERE x.test_case_id=t.id
       OR x.test_step_id IN (SELECT id FROM test_steps WHERE test_case_id=t.id)) AS attachment_count
  FROM test_cases t JOIN applications a ON a.id=t.application_id`;

const MODULE_PATHS = `WITH RECURSIVE p AS (
    SELECT id, name::text AS path FROM modules WHERE parent_id IS NULL
    UNION ALL SELECT m.id, p.path || ' > ' || m.name FROM modules m JOIN p ON m.parent_id=p.id)`;

async function saveTestCase(c, id, b) {
  const description = String(b.description || '').trim();
  if (!description) throw fail(400, 'Description is required');
  if (!b.application_id) throw fail(400, 'Application is required');
  const vals = [b.application_id, b.module_id || null, description, b.expected_result || '', b.status || 'Draft'];
  const tc = id
    ? (await c.query(`UPDATE test_cases SET application_id=$1, module_id=$2, description=$3, expected_result=$4,
        status=$5, updated_at=now() WHERE id=$6 RETURNING *`, [...vals, id])).rows[0]
    : (await c.query(`INSERT INTO test_cases (application_id,module_id,description,expected_result,status)
        VALUES ($1,$2,$3,$4,$5) RETURNING *`, vals)).rows[0];
  if (!tc) throw fail(404, 'Test case not found');
  // Existing steps are updated in place so their attachments survive.
  const steps = [];
  for (const [i, s] of (Array.isArray(b.steps) ? b.steps : []).entries()) {
    const args = [i + 1, String(s.action || ''), String(s.expected || '')];
    let row = s.id ? (await c.query('UPDATE test_steps SET position=$1, action=$2, expected=$3 WHERE id=$4 AND test_case_id=$5 RETURNING *',
      [...args, s.id, tc.id])).rows[0] : null;
    row ||= (await c.query('INSERT INTO test_steps (position,action,expected,test_case_id) VALUES ($1,$2,$3,$4) RETURNING *', [...args, tc.id])).rows[0];
    steps.push(row);
  }
  await c.query('DELETE FROM test_steps WHERE test_case_id=$1 AND id <> ALL($2::int[])', [tc.id, steps.map((s) => s.id)]);
  return { ...tc, steps };
}

async function ensureStructure(c, appName, pathText) {
  const app = (await c.query('SELECT id FROM applications WHERE lower(name)=lower($1)', [appName])).rows[0]
    || (await c.query('INSERT INTO applications (name) VALUES ($1) RETURNING id', [appName])).rows[0];
  let parent = null;
  for (const name of pathText.split('>').map((s) => s.trim()).filter(Boolean)) {
    const m = (await c.query('SELECT id FROM modules WHERE application_id=$1 AND parent_id IS NOT DISTINCT FROM $2::int AND lower(name)=lower($3)', [app.id, parent, name])).rows[0]
      || (await c.query('INSERT INTO modules (application_id,parent_id,name) VALUES ($1,$2,$3) RETURNING id', [app.id, parent, name])).rows[0];
    parent = m.id;
  }
  return { application_id: app.id, module_id: parent };
}

async function newCycle(c, sprintId, user) {
  const { id } = (await c.query(`INSERT INTO cycles (sprint_id, cycle_no, created_by)
    SELECT $1::int, coalesce(max(cycle_no),0)+1, $2 FROM cycles WHERE sprint_id=$1::int RETURNING id`, [sprintId, user])).rows[0];
  await c.query('INSERT INTO results (cycle_id, test_case_id) SELECT $1, test_case_id FROM sprint_test_cases WHERE sprint_id=$2', [id, sprintId]);
  return id;
}

// Routes that need no login: company name (for the login screen) and login itself.
export function publicRoutes(router, { query }) {
  router.get('/settings', wrap(async (req, res) => {
    const { rows } = await query("SELECT value FROM settings WHERE key='company_name'");
    res.json({ company_name: rows[0]?.value || 'TestDeck', roles: ROLES });
  }));
  router.post('/login', wrap(async (req, res) => {
    const { userid, role } = req.body || {};
    if (!validUser(userid)) throw fail(400, 'User id: 1-40 letters, digits or . _ @ -');
    if (!ROLES[role]) throw fail(400, 'Choose a role');
    await query(`INSERT INTO users (userid, role) VALUES ($1,$2)
      ON CONFLICT (userid) DO UPDATE SET role=EXCLUDED.role, last_login=now()`, [userid, role], userid);
    res.json({ userid, role, perms: permsOf(role) });
  }));
}

export function privateRoutes(router, { query, tx }) {
  const q = (req, sql, params) => query(sql, params, req.user);
  router.use(auth);

  router.get('/me', (req, res) => res.json({ userid: req.user, role: req.role, perms: permsOf(req.role) }));
  router.put('/settings', need('settings'), wrap(async (req, res) => {
    const name = String(req.body.company_name || '').trim();
    if (!name) throw fail(400, 'Company name is required');
    await q(req, "UPDATE settings SET value=$1 WHERE key='company_name'", [name]);
    res.json({ company_name: name });
  }));

  // ---- applications, modules and sub modules
  router.get('/tree', wrap(async (req, res) => {
    res.json({
      applications: (await q(req, 'SELECT id, name FROM applications ORDER BY lower(name)')).rows,
      modules: (await q(req, 'SELECT id, application_id, parent_id, name FROM modules ORDER BY lower(name)')).rows,
    });
  }));
  const nameOf = (req) => { const n = String(req.body.name || '').trim(); if (!n) throw fail(400, 'Name is required'); return n; };
  router.post('/applications', need('struct.write'), wrap(async (req, res) =>
    res.status(201).json((await q(req, 'INSERT INTO applications (name) VALUES ($1) RETURNING id, name', [nameOf(req)])).rows[0])));
  router.put('/applications/:id', need('struct.write'), wrap(async (req, res) => {
    const { rows } = await q(req, 'UPDATE applications SET name=$1 WHERE id=$2 RETURNING id, name', [nameOf(req), req.params.id]);
    if (!rows[0]) throw fail(404, 'Not found');
    res.json(rows[0]);
  }));
  router.delete('/applications/:id', need('struct.delete'), wrap(async (req, res) => {
    await q(req, 'DELETE FROM applications WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  }));
  router.post('/modules', need('struct.write'), wrap(async (req, res) => {
    const { application_id, parent_id } = req.body;
    if (!application_id) throw fail(400, 'Application is required');
    res.status(201).json((await q(req, 'INSERT INTO modules (application_id,parent_id,name) VALUES ($1,$2,$3) RETURNING id, application_id, parent_id, name',
      [application_id, parent_id || null, nameOf(req)])).rows[0]);
  }));
  router.put('/modules/:id', need('struct.write'), wrap(async (req, res) => {
    const { rows } = await q(req, 'UPDATE modules SET name=$1 WHERE id=$2 RETURNING id, name', [nameOf(req), req.params.id]);
    if (!rows[0]) throw fail(404, 'Not found');
    res.json(rows[0]);
  }));
  router.delete('/modules/:id', need('struct.delete'), wrap(async (req, res) => {
    await q(req, 'DELETE FROM modules WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  }));

  // ---- test cases
  router.get('/test-cases', wrap(async (req, res) => res.json((await q(req, TEST_CASES + ' ORDER BY t.id')).rows)));
  router.post('/test-cases', need('tc.write'), wrap(async (req, res) =>
    res.status(201).json(await tx(req.user, (c) => saveTestCase(c, null, req.body)))));
  router.put('/test-cases/:id', need('tc.write'), wrap(async (req, res) =>
    res.json(await tx(req.user, (c) => saveTestCase(c, req.params.id, req.body)))));
  router.delete('/test-cases/:id', need('tc.delete'), wrap(async (req, res) => {
    await q(req, 'DELETE FROM test_cases WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  }));
  // Files of a test case and of its steps (the expected screenshots).
  router.get('/test-cases/:id/attachments', wrap(async (req, res) => {
    res.json((await q(req, `SELECT id, test_case_id, test_step_id, file_name, mime_type, size_bytes FROM attachments
      WHERE test_case_id=$1 OR test_step_id IN (SELECT id FROM test_steps WHERE test_case_id=$1) ORDER BY id`, [req.params.id])).rows);
  }));

  // ---- Excel
  router.get('/export.xlsx', wrap(async (req, res) => {
    const sql = `${MODULE_PATHS} SELECT t.tc_code, a.name AS application, coalesce(p.path,'') AS module_path, t.description,
      t.expected_result, t.status, coalesce((SELECT jsonb_agg(jsonb_build_object('action',s.action,'expected',s.expected) ORDER BY s.position)
        FROM test_steps s WHERE s.test_case_id=t.id), '[]'::jsonb) AS steps
      FROM test_cases t JOIN applications a ON a.id=t.application_id LEFT JOIN p ON p.id=t.module_id ORDER BY t.id`;
    const cases = req.query.template ? [] : (await q(req, sql)).rows;
    res.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${req.query.template ? 'test-case-template' : 'test-cases'}.xlsx"` });
    res.send(await buildWorkbook(casesToRows(cases)));
  }));
  router.post('/import', need('tc.write'), (req, res, next) => router.rawBody(req, res, next), wrap(async (req, res) => {
    if (!req.body?.length) throw fail(400, 'No file received');
    let rows;
    try { rows = await readRows(req.body); } catch { throw fail(400, 'That is not a valid .xlsx file'); }
    const { cases, errors } = rowsToCases(rows);
    const valid = new Map((await q(req, 'SELECT name FROM review_statuses')).rows.map((r) => [r.name.toLowerCase(), r.name]));
    cases.forEach((t) => { const s = valid.get(t.status.toLowerCase()); s ? (t.status = s) : errors.push(`Row ${t.line}: unknown status "${t.status}"`); });
    if (errors.length) throw fail(400, `Nothing was imported. ${errors.slice(0, 10).join('; ')}${errors.length > 10 ? ` (+${errors.length - 10} more)` : ''}`);
    await tx(req.user, async (c) => {
      for (const t of cases) await saveTestCase(c, null, { ...t, ...(await ensureStructure(c, t.application, t.modulePath)) });
    });
    res.json({ created: cases.length });
  }));

  // ---- sprints, cycles, results
  router.get('/sprints', wrap(async (req, res) => {
    res.json((await q(req, `SELECT s.id, s.name, s.created_by, s.created_at,
      (SELECT count(*)::int FROM sprint_test_cases l WHERE l.sprint_id=s.id) AS test_count FROM sprints s ORDER BY s.id DESC`)).rows);
  }));
  router.post('/sprints', need('sprint.write'), wrap(async (req, res) => {
    const name = String(req.body.name || '').trim();
    const ids = [...new Set((req.body.testCaseIds || []).map(Number))].filter(Boolean);
    if (!name || !ids.length) throw fail(400, 'Sprint name and at least one test case are required');
    res.status(201).json(await tx(req.user, async (c) => {
      const s = (await c.query('INSERT INTO sprints (name) VALUES ($1) RETURNING id', [name])).rows[0];
      const added = await c.query('INSERT INTO sprint_test_cases (sprint_id, test_case_id) SELECT $1, id FROM test_cases WHERE id = ANY($2::int[])', [s.id, ids]);
      if (!added.rowCount) throw fail(400, 'None of the chosen test cases exist');
      return { sprint_id: s.id, cycle_id: await newCycle(c, s.id, req.user) };
    }));
  }));
  router.delete('/sprints/:id', need('sprint.delete'), wrap(async (req, res) => {
    await q(req, 'DELETE FROM sprints WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  }));
  // Starting a cycle while an earlier one is unfinished needs { force: true }.
  router.post('/sprints/:id/cycles', need('sprint.write'), wrap(async (req, res) => {
    res.status(201).json(await tx(req.user, async (c) => {
      const open = (await c.query(`${CYCLES} WHERE c.sprint_id=$1${GROUP}`, [req.params.id])).rows.filter((x) => x.status !== 'Completed');
      if (open.length && !req.body?.force) {
        throw fail(409, `Cycle ${open.map((x) => x.cycle_no).join(', ')} of this sprint is not finished yet.`, { code: 'CYCLE_ACTIVE' });
      }
      return { cycle_id: await newCycle(c, req.params.id, req.user) };
    }));
  }));
  router.get('/cycles', wrap(async (req, res) => res.json((await q(req, CYCLES + GROUP)).rows)));
  router.get('/cycles/:id/results', wrap(async (req, res) => {
    res.json((await q(req, `SELECT r.id, r.cycle_id, r.test_case_id, r.status, r.actual_result, r.executed_by, r.finished_at,
      t.tc_code, t.description, t.expected_result FROM results r JOIN test_cases t ON t.id=r.test_case_id
      WHERE r.cycle_id=$1 ORDER BY t.id`, [req.params.id])).rows);
  }));
  router.get('/results/:id/steps', wrap(async (req, res) => {
    res.json((await q(req, `SELECT s.id AS step_id, s.position, s.action, s.expected, coalesce(rs.actual,'') AS actual
      FROM results r JOIN test_steps s ON s.test_case_id=r.test_case_id
      LEFT JOIN result_steps rs ON rs.result_id=r.id AND rs.test_step_id=s.id
      WHERE r.id=$1 ORDER BY s.position`, [req.params.id])).rows);
  }));
  // Actual screenshots of a result and of its steps.
  router.get('/results/:id/attachments', wrap(async (req, res) => {
    res.json((await q(req, `SELECT a.id, a.result_id, rs.test_step_id, a.file_name, a.mime_type, a.size_bytes
      FROM attachments a LEFT JOIN result_steps rs ON rs.id=a.result_step_id
      WHERE a.result_id=$1 OR rs.result_id=$1 ORDER BY a.id`, [req.params.id])).rows);
  }));
  router.put('/results/:id', need('execute'), wrap(async (req, res) => {
    const { status, actual_result = '', steps = [] } = req.body;
    res.json(await tx(req.user, async (c) => {
      const { rows } = await c.query(`UPDATE results SET status=$1::text, actual_result=$2, executed_by=$3,
        started_at = CASE WHEN $1::text='Not Run' THEN NULL WHEN started_at IS NULL THEN now() ELSE started_at END,
        finished_at = CASE WHEN $1::text IN ('Not Run','Running') THEN NULL WHEN status=$1::text THEN finished_at ELSE now() END
        WHERE id=$4 RETURNING id, status, actual_result, executed_by`, [status, actual_result, req.user, req.params.id]);
      if (!rows[0]) throw fail(404, 'Result not found');
      for (const s of steps) {
        await c.query(`INSERT INTO result_steps (result_id, test_step_id, actual) VALUES ($1,$2,$3)
          ON CONFLICT (result_id, test_step_id) DO UPDATE SET actual=EXCLUDED.actual`, [req.params.id, s.step_id, String(s.actual || '')]);
      }
      return rows[0];
    }));
  }));

  // ---- dashboard and monitoring
  router.get('/dashboard', wrap(async (req, res) => {
    const rows = async (sql) => (await q(req, sql)).rows;
    res.json({
      byReview: await rows('SELECT status AS label, count(*)::int AS value FROM test_cases GROUP BY status ORDER BY status'),
      byApplication: await rows(`SELECT a.name AS label, count(t.id)::int AS value FROM applications a
        LEFT JOIN test_cases t ON t.application_id=a.id GROUP BY a.id ORDER BY 2 DESC, 1`),
      cycles: await rows(CYCLES + GROUP),
    });
  }));
  router.get('/monitor', wrap(async (req, res) => {
    const started = Date.now();
    await q(req, 'SELECT 1');
    const dbMs = Date.now() - started;
    const running = (await q(req, `SELECT r.id, t.tc_code, t.description, r.executed_by, s.name AS sprint, c.cycle_no,
      extract(epoch FROM now()-r.started_at)::int AS seconds
      FROM results r JOIN test_cases t ON t.id=r.test_case_id JOIN cycles c ON c.id=r.cycle_id
      JOIN sprints s ON s.id=c.sprint_id WHERE r.status='Running' ORDER BY r.started_at`)).rows;
    res.json({ dbMs, uptime: Math.round(process.uptime()), requests: stats.requests, errors: stats.errors,
      avgMs: stats.requests ? Math.round(stats.totalMs / stats.requests) : 0, running });
  }));
}
