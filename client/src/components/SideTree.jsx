import { useState } from 'react';
import { api, can, run } from '../api.js';
import { useStructure } from '../structure.jsx';

// Permanent, collapsible tree: All > application > module > sub module (to any depth).
export default function SideTree({ sel, onSelect, countFor }) {
  const st = useStructure();
  const [closed, setClosed] = useState(new Set());
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem('testdeck.tree') === 'hidden'; } catch { return false; } });
  const toggleHidden = () => { setHidden(!hidden); try { localStorage.setItem('testdeck.tree', hidden ? 'shown' : 'hidden'); } catch { /* ignore */ } };
  const flip = (k) => setClosed((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n; });

  const rename = run(async (kind, node) => {
    const name = prompt('New name', node.name);
    if (!name?.trim() || name === node.name) return;
    await api(`/${kind === 'app' ? 'applications' : 'modules'}/${node.id}`, 'PUT', { name });
    await st.reload();
  });
  const remove = run(async (kind, node) => {
    if (!confirm(`Delete "${node.name}"? It must be empty.`)) return;
    await api(`/${kind === 'app' ? 'applications' : 'modules'}/${node.id}`, 'DELETE');
    if (sel.kind === kind && sel.id === node.id) onSelect({ kind: 'all' });
    await st.reload();
  });
  const addApp = run(async () => {
    const name = prompt('New application name');
    if (name?.trim()) { await api('/applications', 'POST', { name }); await st.reload(); }
  });
  const addSub = run(async (appId, parent) => {
    const name = prompt(parent ? 'New sub module name' : 'New module name');
    if (name?.trim()) { await api('/modules', 'POST', { application_id: appId, parent_id: parent, name }); await st.reload(); }
  });

  const Row = ({ kind, node, depth, children, hasKids, appId }) => {
    const key = kind + node.id;
    const on = sel.kind === kind && sel.id === node.id;
    return (
      <div>
        <div className={`group flex items-center gap-1 rounded px-1 py-0.5 text-sm ${on ? 'bg-brand-100 font-medium' : 'hover:bg-slate-100'}`} style={{ paddingLeft: depth * 14 + 4 }}>
          <button className="w-4 text-slate-500" aria-label="Expand or collapse" onClick={() => flip(key)}>{hasKids ? (closed.has(key) ? '▸' : '▾') : ''}</button>
          <button className="min-w-0 flex-1 truncate text-left" onClick={() => onSelect({ kind, id: node.id })}>{node.name}</button>
          <span className="text-xs text-slate-400">{countFor({ kind, id: node.id })}</span>
          <span className="hidden gap-1 text-xs group-hover:flex">
            {can('struct.write') && <button title="Add sub module" onClick={() => addSub(appId, kind === 'mod' ? node.id : null)}>＋</button>}
            {can('struct.write') && <button title="Rename" onClick={() => rename(kind, node)}>✎</button>}
            {can('struct.delete') && <button title="Delete" className="text-red-600" onClick={() => remove(kind, node)}>✕</button>}
          </span>
        </div>
        {!closed.has(key) && children}
      </div>
    );
  };
  const mods = (appId, parent, depth) => st.kids(appId, parent).map((m) => {
    const sub = st.kids(appId, m.id);
    return <Row key={m.id} kind="mod" node={m} depth={depth} appId={appId} hasKids={sub.length > 0}>{mods(appId, m.id, depth + 1)}</Row>;
  });

  if (hidden) return <button className="btn h-fit" title="Show tree" onClick={toggleHidden}>»</button>;
  return (
    <aside className="card h-fit w-64 shrink-0 !p-2">
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="text-xs font-semibold uppercase text-slate-500">Tree</span>
        <span className="flex gap-1">
          {can('struct.write') && <button className="text-xs text-brand-600" onClick={addApp}>+ App</button>}
          <button className="text-xs" title="Hide tree" onClick={toggleHidden}>«</button>
        </span>
      </div>
      <button className={`mb-1 w-full rounded px-2 py-0.5 text-left text-sm ${sel.kind === 'all' ? 'bg-brand-100 font-medium' : 'hover:bg-slate-100'}`} onClick={() => onSelect({ kind: 'all' })}>
        All applications <span className="float-right text-xs text-slate-400">{countFor({ kind: 'all' })}</span>
      </button>
      {st.applications.map((a) => (
        <Row key={a.id} kind="app" node={a} depth={0} appId={a.id} hasKids={st.kids(a.id, null).length > 0}>{mods(a.id, null, 1)}</Row>
      ))}
    </aside>
  );
}
