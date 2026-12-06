import { useState } from 'react';
import { api, run } from '../api.js';

export default function Settings({ company, onCompany }) {
  const [name, setName] = useState(company);
  const save = run(async () => { const r = await api('/settings', 'PUT', { company_name: name }); onCompany(r.company_name); alert('Saved'); });
  return (
    <div className="card max-w-md space-y-3">
      <h1 className="text-xl font-semibold">Settings</h1>
      <label className="block text-sm font-medium">Company name (shown in the header and on the login screen)
        <input className="input mt-1 font-normal" value={name} onChange={(e) => setName(e.target.value)} /></label>
      <button className="btn-primary" disabled={!name.trim()} onClick={save}>Save</button>
    </div>
  );
}
