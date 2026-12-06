import { useState } from 'react';
import { api, run, setSession } from '../api.js';

export default function Login({ company, roles, onLogin }) {
  const [userid, setUserid] = useState('');
  const [role, setRole] = useState('');
  const go = run(async (e) => {
    e.preventDefault();
    const s = await api('/login', 'POST', { userid: userid.trim(), role });
    setSession(s);
    onLogin(s);
  });
  return (
    <div className="mx-auto mt-24 w-full max-w-sm">
      <form className="card space-y-3" onSubmit={go}>
        <h1 className="text-xl font-semibold">{company}</h1>
        <p className="text-xs text-slate-500">Demo login: any user id, then pick a role. There is no password.</p>
        <label className="block text-sm font-medium">User id
          <input className="input mt-1 font-normal" required autoFocus value={userid} onChange={(e) => setUserid(e.target.value)} /></label>
        <label className="block text-sm font-medium">Role
          <select className="input mt-1 font-normal" required value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">Choose…</option>{Object.entries(roles).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
        <button className="btn-primary w-full">Log in</button>
      </form>
    </div>
  );
}
