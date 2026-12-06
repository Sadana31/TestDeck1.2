// Excel format: one row per step. A row with a Description starts a new test case;
// the rows below it with an empty Description are its further steps.
export const HEADERS = ['Application', 'Module Path', 'TC ID', 'Description', 'Expected Result', 'Status', 'Step Action', 'Step Expected'];

export function casesToRows(cases) {
  const rows = [];
  for (const t of cases) {
    const steps = t.steps.length ? t.steps : [{ action: '', expected: '' }];
    steps.forEach((s, i) => rows.push(i === 0
      ? [t.application, t.module_path, t.tc_code, t.description, t.expected_result, t.status, s.action, s.expected]
      : ['', '', '', '', '', '', s.action, s.expected]));
  }
  return rows;
}

// rows: arrays of strings, header row first. Returns { cases, errors }.
export function rowsToCases(rows) {
  const errors = [], cases = [];
  const head = (rows[0] || []).map((h) => String(h).trim().toLowerCase());
  const col = Object.fromEntries(HEADERS.map((h) => [h, head.indexOf(h.toLowerCase())]));
  for (const h of ['Application', 'Description']) if (col[h] < 0) errors.push(`Missing column "${h}" in row 1`);
  if (errors.length) return { cases, errors };
  const get = (r, h) => (col[h] < 0 ? '' : String(r[col[h]] ?? '').trim());
  let cur = null;
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    if (r.every((c) => !String(c ?? '').trim())) return;
    if (get(r, 'Description')) {
      if (!get(r, 'Application')) errors.push(`Row ${line}: Application is required`);
      cur = { line, application: get(r, 'Application'), modulePath: get(r, 'Module Path'), description: get(r, 'Description'),
        expected_result: get(r, 'Expected Result'), status: get(r, 'Status') || 'Draft', steps: [] };
      cases.push(cur);
    } else if (!cur) errors.push(`Row ${line}: a step needs a test case row (with a Description) above it`);
    if (cur && (get(r, 'Step Action') || get(r, 'Step Expected'))) cur.steps.push({ action: get(r, 'Step Action'), expected: get(r, 'Step Expected') });
  });
  if (!cases.length && !errors.length) errors.push('No test cases found');
  return { cases, errors };
}

// Thin exceljs wrappers (exceljs is loaded only when needed).
export async function buildWorkbook(rows) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Test Cases');
  ws.addRow(HEADERS).font = { bold: true };
  rows.forEach((r) => ws.addRow(r));
  [16, 24, 10, 44, 30, 12, 40, 40].forEach((w, i) => { ws.getColumn(i + 1).width = w; ws.getColumn(i + 1).alignment = { wrapText: true, vertical: 'top' }; });
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
export async function readRows(buffer) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  const rows = [];
  ws?.eachRow({ includeEmpty: false }, (row) => rows.push(Array.from({ length: 12 }, (_, n) => row.getCell(n + 1).text)));
  return rows;
}
