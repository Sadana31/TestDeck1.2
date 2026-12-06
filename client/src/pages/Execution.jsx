import { useCallback, useEffect, useState } from 'react';
import { api, can, run } from '../api.js';
import { Badge, Modal, RUN } from '../components/ui.jsx';
import { Attachments } from '../components/Attachments.jsx';
import CheckTree from '../components/CheckTree.jsx';

const CYCLE_STATUS = ['Not Started', 'In Progress', 'Completed'];

function NewSprint({ onClose, onCreated }) {
  const [cases, setCases] = useState([]);
  const [name, setName] = useState('');
  const [ids, setIds] = useState(new Set());
  useEffect(() => { run(async () => setCases(await api('/test-cases')))(); }, []);
  const chosen = cases.filter((t) => ids.has(t.id));
  const create = run(async () => {
    const r = await api('/sprints', 'POST', { name, testCaseIds: [...ids] });
    onCreated(r.cycle_id);
  });
  return (
    <Modal title="New sprint (new test run)" onClose={onClose} size="max-w-6xl">
      <div className="grid gap-4 md:grid-cols-2">
        <div><div className="mb-1 text-sm font-medium">Pick test cases: application, module, sub module or single test cases</div>
          <CheckTree cases={cases} selected={ids} onChange={setIds} /></div>
        <div>
          <label className="mb-3 block text-sm font-medium">Sprint name *
            <input className="input mt-1 font-normal" autoFocus placeholder="e.g. Sprint 12" value={name} onChange={(e) => setName(e.target.value)} /></label>
          <div className="mb-1 text-sm font-medium">Selected ({chosen.length})</div>
          <div className="mb-3 max-h-[50vh] overflow-y-auto rounded border">
            {chosen.map((t) => (
              <div key={t.id} className="flex items-center gap-2 border-b px-2 py-1 text-sm">
                <span className="font-mono">{t.tc_code}</span><span className="mr-auto truncate">{t.description.split('\n')[0]}</span>
                <button className="text-red-600" onClick={() => { const s = new Set(ids); s.delete(t.id); setIds(s); }}>×</button>
              </div>
            ))}
            {!chosen.length && <p className="p-2 text-sm text-slate-500">Nothing selected yet.</p>}
          </div>
          <button className="btn-primary" disabled={!name.trim() || !ids.size} onClick={create}>Create sprint and cycle 1</button>
        </div>
      </div>
    </Modal>
  );
}

// Expected (from the test case) on the left, actual (typed by the tester) on the right.
function Execute({ result, onClose, onChanged }) {
  const canRun = can('execute');
  const [steps, setSteps] = useState([]);
  const [actual, setActual] = useState(result.actual_result);
  const [status, setStatus] = useState(result.status);
  const [expAtt, setExpAtt] = useState([]);
  const [actAtt, setActAtt] = useState([]);
  const loadExp = useCallback(run(async () => setExpAtt(await api(`/test-cases/${result.test_case_id}/attachments`))), [result.test_case_id]);
  const loadAct = useCallback(run(async () => setActAtt(await api(`/results/${result.id}/attachments`))), [result.id]);
  useEffect(() => { run(async () => setSteps(await api(`/results/${result.id}/steps`)))(); loadExp(); loadAct(); }, [result.id]);

  const save = run(async (s) => {
    await api(`/results/${result.id}`, 'PUT', { status: s, actual_result: actual, steps: steps.map(({ step_id, actual }) => ({ step_id, actual })) });
    setStatus(s);
    await onChanged();
  });
  const Files = ({ items }) => items.length ? (
    <div className="mt-1 flex flex-wrap gap-2">{items.map((f) => (
      <a key={f.id} href={`/api/attachments/${f.id}`} target="_blank" rel="noreferrer" className="w-28 text-xs text-brand-600">
        {f.mime_type.startsWith('image/') && <img src={`/api/attachments/${f.id}`} alt="" className="mb-1 h-16 w-28 rounded border object-cover" />}{f.file_name}</a>))}</div>
  ) : null;

  return (
    <Modal title={`Execute ${result.tc_code}`} onClose={onClose} size="max-w-5xl">
      <p className="mb-3 whitespace-pre-line">{result.description} <Badge value={status} /></p>
      <div className="grid grid-cols-2 gap-3 border-b pb-1 text-xs font-semibold uppercase text-slate-500"><span>Expected</span><span>Actual</span></div>
      {steps.map((s) => (
        <div key={s.step_id} className="grid grid-cols-2 gap-3 border-b py-3">
          <div><div className="text-sm font-medium">Step {s.position}</div>
            <div className="whitespace-pre-line text-sm">{s.action}</div>
            {s.expected && <div className="mt-1 whitespace-pre-line rounded bg-slate-50 p-2 text-sm">{s.expected}</div>}
            <Files items={expAtt.filter((a) => a.test_step_id === s.step_id)} /></div>
          <div>
            <textarea className="input" rows="3" placeholder="What actually happened" disabled={!canRun} value={s.actual}
              onChange={(e) => setSteps(steps.map((x) => (x.step_id === s.step_id ? { ...x, actual: e.target.value } : x)))} />
            <div className="mt-1"><Attachments owner="result-steps" id={`${result.id}:${s.step_id}`} items={actAtt.filter((a) => a.test_step_id === s.step_id)} reload={loadAct} readOnly={!canRun} /></div>
          </div>
        </div>
      ))}
      <div className="grid grid-cols-2 gap-3 py-3">
        <div><div className="text-sm font-medium">Overall expected</div>
          <div className="whitespace-pre-line text-sm">{result.expected_result || <span className="text-slate-400">None</span>}</div>
          <Files items={expAtt.filter((a) => a.test_case_id)} /></div>
        <div><textarea className="input" rows="3" placeholder="Overall actual result / notes" disabled={!canRun} value={actual} onChange={(e) => setActual(e.target.value)} />
          <div className="mt-1"><Attachments owner="results" id={result.id} items={actAtt.filter((a) => a.result_id)} reload={loadAct} readOnly={!canRun} /></div></div>
      </div>
      {canRun
        ? <div className="flex flex-wrap gap-2">
            <button className="btn" onClick={() => save(status)}>Save notes</button>
            {[['Running', 'Start'], ['Pass', 'Pass'], ['Fail', 'Fail'], ['Blocked', 'Blocked'], ['Not Run', 'Reset']].map(([s, label]) => <button key={s} className="btn" onClick={() => save(s)}>{label}</button>)}
          </div>
        : <p className="text-sm text-slate-500">Your role can view results but not change them.</p>}
    </Modal>
  );
}

export default function Execution() {
  const [cycles, setCycles] = useState([]);
  const [cycleId, setCycleId] = useState(null);
  const [results, setResults] = useState([]);
  const [creating, setCreating] = useState(false);
  const [active, setActive] = useState(null);
  const [q, setQ] = useState('');
  const [fStatus, setFStatus] = useState('');

  const loadCycles = run(async () => { const d = await api('/cycles'); setCycles(d); setCycleId((id) => id ?? d[0]?.id ?? null); });
  const loadResults = run(async () => setResults(cycleId ? await api(`/cycles/${cycleId}/results`) : []));
  useEffect(() => { loadCycles(); }, []);
  useEffect(() => { loadResults(); }, [cycleId]);
  const cycle = cycles.find((c) => c.id === cycleId);
  const visible = cycles.filter((c) => c.sprint.toLowerCase().includes(q.toLowerCase()) && (!fStatus || c.status === fStatus));

  const newCycle = run(async () => {
    const go = async (force) => {
      const r = await api(`/sprints/${cycle.sprint_id}/cycles`, 'POST', { force });
      await loadCycles(); setCycleId(r.cycle_id);
    };
    try { await go(false); } catch (e) {
      if (e.data?.code !== 'CYCLE_ACTIVE') throw e;
      if (confirm(`Warning: ${e.message}\n\nStart a new cycle anyway?`)) await go(true);
    }
  });
  const removeSprint = run(async () => {
    if (!confirm(`Delete sprint "${cycle.sprint}" with all its cycles and results?`)) return;
    await api(`/sprints/${cycle.sprint_id}`, 'DELETE');
    setCycleId(null); await loadCycles();
  });

  return (
    <>
      <div className="mb-4 flex items-center justify-between">
        <h1 className="text-xl font-semibold">Sprints and execution cycles</h1>
        {can('sprint.write') && <button className="btn-primary" onClick={() => setCreating(true)}>+ New sprint</button>}
      </div>
      <div className="grid gap-4 md:grid-cols-[17rem_1fr]">
        <aside className="space-y-2">
          <input className="input" placeholder="Filter sprints" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input" value={fStatus} onChange={(e) => setFStatus(e.target.value)}>
            <option value="">All cycle statuses</option>{CYCLE_STATUS.map((s) => <option key={s}>{s}</option>)}
          </select>
          {visible.map((c) => (
            <button key={c.id} onClick={() => setCycleId(c.id)} className={`card block w-full text-left ${c.id === cycleId ? '!border-brand-600 ring-1 ring-brand-600' : ''}`}>
              <div className="font-medium">{c.sprint}</div>
              <div className="mb-1 text-sm text-slate-500">Cycle {c.cycle_no} · {c.total - c.not_run - c.running}/{c.total} done</div>
              <Badge value={c.status} />
            </button>
          ))}
          {!visible.length && <p className="text-sm text-slate-500">No sprints to show.</p>}
        </aside>
        {cycle && (
          <section className="card min-w-0 overflow-x-auto">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h2 className="mr-auto font-semibold">{cycle.sprint} · Cycle {cycle.cycle_no} <Badge value={cycle.status} /></h2>
              {can('sprint.write') && <button className="btn" onClick={newCycle}>Start new cycle</button>}
              {can('sprint.delete') && <button className="btn text-red-600" onClick={removeSprint}>Delete sprint</button>}
            </div>
            <table className="w-full">
              <thead className="border-b"><tr>{['ID', 'Description', 'Result', 'Tester', ''].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody className="divide-y">
                {results.map((r) => (
                  <tr key={r.id}>
                    <td className="td whitespace-nowrap font-mono">{r.tc_code}</td>
                    <td className="td whitespace-pre-line">{r.description}</td>
                    <td className="td"><Badge value={r.status} /></td>
                    <td className="td">{r.executed_by}</td>
                    <td className="td text-right"><button className="btn" onClick={() => setActive(r)}>{can('execute') ? 'Execute' : 'View'}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
      </div>
      {creating && <NewSprint onClose={() => setCreating(false)} onCreated={async (id) => { setCreating(false); await loadCycles(); setCycleId(id); }} />}
      {active && <Execute key={active.id} result={active} onClose={() => setActive(null)} onChanged={() => Promise.all([loadResults(), loadCycles()])} />}
    </>
  );
}
