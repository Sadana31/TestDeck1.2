import { api, can, run } from '../api.js';
import { useStructure } from '../structure.jsx';

// Application + module/sub module pickers with "+ Add" entries.
export default function ModuleSelect({ value, onChange, className = '' }) {
  const st = useStructure();
  const canAdd = can('struct.write');
  const flat = [];
  const walk = (parent, depth) => st.kids(value.application_id, parent).forEach((m) => { flat.push({ ...m, depth }); walk(m.id, depth + 1); });
  if (value.application_id) walk(null, 0);

  const pickApp = run(async (e) => {
    const v = e.target.value;
    if (v !== '__add') return onChange({ application_id: v ? +v : null, module_id: null });
    const name = prompt('New application name');
    if (!name?.trim()) return;
    const a = await api('/applications', 'POST', { name });
    await st.reload();
    onChange({ application_id: a.id, module_id: null });
  });
  const pickModule = run(async (e) => {
    const v = e.target.value;
    if (v !== '__add' && v !== '__sub') return onChange({ ...value, module_id: v ? +v : null });
    const parent = v === '__sub' ? value.module_id : null;
    const name = prompt(parent ? `New sub module under "${st.byId[parent].name}"` : 'New module name');
    if (!name?.trim()) return;
    const m = await api('/modules', 'POST', { application_id: value.application_id, parent_id: parent, name });
    await st.reload();
    onChange({ ...value, module_id: m.id });
  });

  return (
    <div className={`flex gap-2 ${className}`}>
      <select className="input" aria-label="Application" value={value.application_id || ''} onChange={pickApp}>
        <option value="">Application…</option>
        {st.applications.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        {canAdd && <option value="__add">+ Add application…</option>}
      </select>
      <select className="input" aria-label="Module" value={value.module_id || ''} onChange={pickModule} disabled={!value.application_id}>
        <option value="">(no module)</option>
        {flat.map((m) => <option key={m.id} value={m.id}>{'  '.repeat(m.depth)}{m.depth ? '↳ ' : ''}{m.name}</option>)}
        {canAdd && <option value="__add">+ Add module…</option>}
        {canAdd && value.module_id && <option value="__sub">+ Add sub module under selected…</option>}
      </select>
    </div>
  );
}
