import { useEffect, useState } from 'react';
import { api, run } from '../api.js';
import { Badge } from '../components/ui.jsx';

const SERIES = [['pass', 'Pass', 'bg-green-600'], ['fail', 'Fail', 'bg-red-600'], ['blocked', 'Blocked', 'bg-amber-500'],
  ['running', 'Running', 'bg-blue-500'], ['not_run', 'Not Run', 'bg-slate-300']];

const Bars = ({ title, data }) => {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="card">
      <h2 className="mb-3 font-semibold">{title}</h2>
      {data.map((d) => (
        <div key={d.label} className="mb-2 flex items-center gap-2 text-sm">
          <span className="w-32 truncate">{d.label}</span>
          <div className="flex-1"><div className="h-4 rounded-r bg-brand-600" style={{ width: `${(d.value / max) * 100}%` }} /></div>
          <span className="w-8 text-right">{d.value}</span>
        </div>
      ))}
      {!data.length && <p className="text-sm text-slate-500">No data yet.</p>}
    </div>
  );
};

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [sprint, setSprint] = useState('');
  const [cycleStatus, setCycleStatus] = useState('');
  const [on, setOn] = useState(SERIES.map(([k]) => k)); // result statuses shown
  useEffect(() => { run(async () => setData(await api('/dashboard')))(); }, []);
  if (!data) return <p>Loading…</p>;

  const cycles = data.cycles.filter((c) => (!sprint || c.sprint === sprint) && (!cycleStatus || c.status === cycleStatus));
  const sum = (k) => cycles.reduce((n, c) => n + c[k], 0);
  const decided = (on.includes('pass') ? sum('pass') : 0) + (on.includes('fail') ? sum('fail') : 0);
  const tiles = [['Cycles', cycles.length], ...SERIES.filter(([k]) => on.includes(k)).map(([k, l]) => [l, sum(k)]),
    ['Pass rate', sum('pass') + sum('fail') ? `${Math.round((sum('pass') / (sum('pass') + sum('fail'))) * 100)}%` : '–']];
  const flip = (k) => setOn(on.includes(k) ? on.filter((x) => x !== k) : [...on, k]);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Dashboard</h1>
      <div className="card flex flex-wrap items-center gap-3 text-sm">
        <select className="input !w-44" aria-label="Sprint" value={sprint} onChange={(e) => setSprint(e.target.value)}>
          <option value="">All sprints</option>{[...new Set(data.cycles.map((c) => c.sprint))].map((s) => <option key={s}>{s}</option>)}
        </select>
        <select className="input !w-44" aria-label="Cycle status" value={cycleStatus} onChange={(e) => setCycleStatus(e.target.value)}>
          <option value="">All cycle statuses</option>{['Not Started', 'In Progress', 'Completed'].map((s) => <option key={s}>{s}</option>)}
        </select>
        <span className="text-slate-500">Show results:</span>
        {SERIES.map(([k, l, color]) => (
          <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={on.includes(k)} onChange={() => flip(k)} /><i className={`h-3 w-3 rounded-sm ${color}`} />{l}</label>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        {tiles.map(([label, value]) => <div key={label} className="card"><div className="text-sm text-slate-500">{label}</div><div className="text-2xl font-bold">{value}</div></div>)}
      </div>
      <p className="text-xs text-slate-500">Pass rate = pass ÷ (pass + fail) over the cycles shown. {decided === 0 && 'Turn on Pass or Fail to see counts.'}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <Bars title="Review status of test cases" data={data.byReview} />
        <Bars title="Test cases by application" data={data.byApplication} />
      </div>
      <div className="card">
        <h2 className="mb-2 font-semibold">Results by cycle</h2>
        {cycles.map((c) => {
          const parts = SERIES.filter(([k]) => on.includes(k) && c[k]);
          return (
            <div key={c.id} className="mb-3 text-sm">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <strong>{c.sprint} · Cycle {c.cycle_no}</strong><Badge value={c.status} />
                <span className="text-slate-500">{parts.map(([k, l]) => `${l} ${c[k]}`).join(' · ')}</span>
              </div>
              <div className="flex h-4 gap-0.5 overflow-hidden rounded bg-slate-50">
                {parts.map(([k, l, color]) => <div key={k} className={color} title={`${l}: ${c[k]}`} style={{ flex: c[k] }} />)}
              </div>
            </div>
          );
        })}
        {!cycles.length && <p className="text-sm text-slate-500">No cycles match these filters.</p>}
      </div>
    </div>
  );
}
