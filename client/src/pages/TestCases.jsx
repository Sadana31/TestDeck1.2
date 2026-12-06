import { useEffect, useRef, useState } from 'react';
import { api, can, download, run } from '../api.js';
import { Badge, Modal, REVIEW } from '../components/ui.jsx';
import ModuleSelect from '../components/ModuleSelect.jsx';
import SideTree from '../components/SideTree.jsx';
import StepsEditor from '../components/StepsEditor.jsx';
import { PendingFiles } from '../components/Attachments.jsx';
import TestCaseForm, { emptyCase, saveCase } from '../components/TestCaseForm.jsx';
import { useStructure } from '../structure.jsx';

const ORDER = ['id', 'application', 'module', 'submodule', 'description', 'steps', 'expected', 'status', 'atta', 'updated'];
const START_HIDDEN = ['updated'];
const KEY = 'testdeck.cols.v2';

export default function TestCases() {
  const st = useStructure();
  const [list, setList] = useState([]);
  const [sel, setSel] = useState({ kind: 'all' });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState(null);
  const [row, setRow] = useState(null);
  const [rowSteps, setRowSteps] = useState(false);
  const [drag, setDrag] = useState(null);
  const file = useRef();
  const [cols, setCols] = useState(() => {
    try { const c = JSON.parse(localStorage.getItem(KEY)); if (c) return { order: [...c.order.filter((k) => ORDER.includes(k)), ...ORDER.filter((k) => !c.order.includes(k))], hidden: c.hidden }; } catch { /* default */ }
    return { order: ORDER, hidden: START_HIDDEN };
  });
  const saveCols = (c) => { setCols(c); try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* ignore */ } };

  const load = run(async () => setList(await api('/test-cases')));
  useEffect(() => { load(); }, []);

  const inSel = (t, s) => s.kind === 'all' || (s.kind === 'app' ? t.application_id === s.id : st.descendants(s.id).has(t.module_id));
  const COLS = {
    id: ['ID', (t) => <span className="whitespace-nowrap font-mono">{t.tc_code}</span>],
    application: ['Application', (t) => t.application],
    module: ['Module', (t) => st.pathOf(t.module_id)[0] || ''],
    submodule: ['Sub module', (t) => st.pathOf(t.module_id).slice(1).join(' › ')],
    description: ['Description', (t) => <div className="line-clamp-3 whitespace-pre-line">{t.description}</div>],
    steps: ['Steps', (t) => t.steps.length || ''],
    expected: ['Expected result', (t) => <div className="line-clamp-3 whitespace-pre-line">{t.expected_result}</div>],
    status: ['Status', (t) => <Badge value={t.status} />],
    atta: ['Atta/SS', (t) => t.attachment_count || ''],
    updated: ['Updated', (t) => new Date(t.updated_at).toLocaleDateString()],
  };
  // The Sub module column only appears once a module is selected in the tree.
  const shown = cols.order.filter((k) => !cols.hidden.includes(k) && (k !== 'submodule' || sel.kind === 'mod'));
  const move = (from, to) => {
    if (!from || from === to) return;
    const o = cols.order.filter((k) => k !== from);
    o.splice(o.indexOf(to), 0, from);
    saveCols({ ...cols, order: o });
  };

  const rows = list.filter((t) => inSel(t, sel) && (!status || t.status === status) &&
    [t.tc_code, t.description, t.application, st.pathOf(t.module_id).join(' ')].join(' ').toLowerCase().includes(search.toLowerCase()));
  const countFor = (s) => list.filter((t) => inSel(t, s)).length;
  const base = () => emptyCase({ application_id: sel.kind === 'app' ? sel.id : sel.kind === 'mod' ? st.byId[sel.id]?.application_id : null, module_id: sel.kind === 'mod' ? sel.id : null });

  const saveRow = run(async (again) => {
    if (!row.description.trim()) return alert('Description is required');
    if (!row.application_id) return alert('Choose an application');
    await saveCase(row);
    setRow(again ? emptyCase({ application_id: row.application_id, module_id: row.module_id }) : null);
    await load();
  });
  const remove = run(async (t) => {
    if (!confirm(`Delete ${t.tc_code}?`)) return;
    await api(`/test-cases/${t.id}`, 'DELETE');
    await load();
  });
  const importFile = run(async (f) => {
    if (!f) return;
    const r = await api('/import', 'POST', f);
    alert(`Imported ${r.created} test case(s).`);
    await Promise.all([load(), st.reload()]);
  });
  const nCols = shown.length + 1;

  return (
    <div className="flex gap-4">
      <SideTree sel={sel} onSelect={setSel} countFor={countFor} />
      <div className="min-w-0 flex-1">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h1 className="mr-auto text-xl font-semibold">Test cases ({rows.length})</h1>
          <input className="input !w-48" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} />
          <select className="input !w-36" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All statuses</option>{REVIEW.map((s) => <option key={s}>{s}</option>)}
          </select>
          <details className="relative">
            <summary className="btn list-none">Columns</summary>
            <div className="card absolute right-0 z-10 mt-1 w-52 space-y-1 shadow-lg">
              {cols.order.map((k) => (
                <label key={k} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={!cols.hidden.includes(k)} onChange={() => saveCols({ ...cols, hidden: cols.hidden.includes(k) ? cols.hidden.filter((h) => h !== k) : [...cols.hidden, k] })} />
                  {COLS[k][0]}{k === 'submodule' && <span className="text-xs text-slate-400">(with a module selected)</span>}
                </label>
              ))}
              <p className="text-xs text-slate-400">Drag column headings to reorder.</p>
              <button className="text-xs text-brand-600" onClick={() => saveCols({ order: ORDER, hidden: START_HIDDEN })}>Reset columns</button>
            </div>
          </details>
          <button className="btn" onClick={run(() => download('/export.xlsx', 'test-cases.xlsx'))}>Export Excel</button>
          {can('tc.write') && <>
            <button className="btn" onClick={run(() => download('/export.xlsx?template=1', 'test-case-template.xlsx'))}>Template</button>
            <button className="btn" onClick={() => file.current.click()}>Import Excel</button>
            <input ref={file} type="file" accept=".xlsx" hidden onChange={(e) => { importFile(e.target.files[0]); e.target.value = ''; }} />
            <button className="btn" onClick={() => setRow(base())}>+ Add row</button>
            <button className="btn-primary" onClick={() => setEditing(base())}>+ Add New (pop-up)</button>
          </>}
        </div>

        <div className="card overflow-x-auto !p-0">
          <table className="w-full min-w-[800px]">
            <thead className="border-b bg-slate-100">
              <tr>
                {shown.map((k) => (
                  <th key={k} className="th cursor-grab select-none" draggable title="Drag to reorder"
                    onDragStart={() => setDrag(k)} onDragOver={(e) => e.preventDefault()} onDrop={() => { move(drag, k); setDrag(null); }}>{COLS[k][0]}</th>
                ))}
                <th className="th"></th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {row && (
                <tr className="bg-brand-50"><td className="td" colSpan={nCols}>
                  <div className="flex flex-wrap items-start gap-2">
                    <textarea className="input !w-72" rows="2" aria-label="New description" placeholder="Description *" value={row.description} onChange={(e) => setRow({ ...row, description: e.target.value })} />
                    <ModuleSelect className="!w-80" value={row} onChange={(v) => setRow({ ...row, ...v })} />
                    <select className="input !w-32" aria-label="New status" value={row.status} onChange={(e) => setRow({ ...row, status: e.target.value })}>{REVIEW.map((s) => <option key={s}>{s}</option>)}</select>
                    <button className="btn" onClick={() => setRowSteps(true)}>Steps &amp; Atta/SS ({row.steps.length}{row._files.length ? ` + ${row._files.length} files` : ''})</button>
                    <button className="btn-primary" onClick={() => saveRow(false)}>Save</button>
                    <button className="btn whitespace-nowrap" onClick={() => saveRow(true)}>Save and Add</button>
                    <button className="btn" onClick={() => setRow(null)}>Cancel</button>
                  </div>
                </td></tr>
              )}
              {rows.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50">
                  {shown.map((k) => <td key={k} className="td">{COLS[k][1](t)}</td>)}
                  <td className="td whitespace-nowrap text-right">
                    <button className="mr-3 text-brand-600" onClick={() => setEditing({ ...t, steps: t.steps.map((s) => ({ ...s, _files: [] })), _files: [] })}>{can('tc.write') ? 'Open' : 'View'}</button>
                    {can('tc.delete') && <button className="text-red-600" onClick={() => remove(t)}>Delete</button>}
                  </td>
                </tr>
              ))}
              {!rows.length && !row && <tr><td className="td text-slate-500" colSpan={nCols}>No test cases to show.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {editing && (
        <Modal title={editing.id ? `${can('tc.write') ? 'Edit' : 'View'} ${editing.tc_code}` : 'New test case'} onClose={() => setEditing(null)}>
          <TestCaseForm initial={editing} onSaved={load} onClose={() => setEditing(null)} />
        </Modal>
      )}
      {rowSteps && row && (
        <Modal title="Steps and attachments for the new row" onClose={() => setRowSteps(false)} size="max-w-3xl">
          <StepsEditor steps={row.steps} onChange={(steps) => setRow({ ...row, steps })} />
          <div className="mt-3"><div className="mb-1 text-sm font-medium">Atta/SS for the whole test case</div>
            <PendingFiles files={row._files} onChange={(_files) => setRow({ ...row, _files })} /></div>
          <p className="mt-3 text-xs text-slate-500">These stay with the new row until you press Save on it.</p>
          <button className="btn-primary mt-2" onClick={() => setRowSteps(false)}>Done</button>
        </Modal>
      )}
    </div>
  );
}
