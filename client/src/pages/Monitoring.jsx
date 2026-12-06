import { useEffect, useState } from 'react';
import { api } from '../api.js';

const time = (s) => `${Math.floor(s / 60)}m ${s % 60}s`;

export default function Monitoring() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const load = () => api('/monitor').then((d) => { setData(d); setError(''); }).catch((e) => setError(e.message));
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Runtime monitoring <span className="text-sm font-normal text-slate-500">refreshes every 5s</span></h1>
      {error && <p className="rounded bg-red-50 p-3 text-red-800">Cannot reach the server or database: {error}</p>}
      {data && !error && (<>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[['API uptime', time(data.uptime)], ['DB ping', `${data.dbMs} ms`], ['Requests', data.requests], ['Avg response', `${data.avgMs} ms`], ['Server errors', data.errors]]
            .map(([l, v]) => <div key={l} className="card"><div className="text-sm text-slate-500">{l}</div><div className="text-2xl font-bold">{v}</div></div>)}
        </div>
        <div className="card">
          <h2 className="mb-2 font-semibold">Tests running now</h2>
          {data.running.map((r) => (
            <div key={r.id} className="flex flex-wrap gap-3 border-b py-2 text-sm">
              <span className="font-mono">{r.tc_code}</span><span className="mr-auto">{r.description}</span>
              <span>{r.sprint} · Cycle {r.cycle_no}</span><span>{r.executed_by}</span><span>{time(r.seconds)}</span>
            </div>))}
          {!data.running.length && <p className="text-sm text-slate-500">Nothing is running. Press Start on a test in Sprints.</p>}
        </div>
      </>)}
    </div>
  );
}
