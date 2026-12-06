import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';

const Ctx = createContext(null);
export const useStructure = () => useContext(Ctx);

// Applications, modules and sub modules, shared by every page.
export function StructureProvider({ children }) {
  const [data, setData] = useState({ applications: [], modules: [] });
  const reload = useCallback(async () => setData(await api('/tree')), []);
  useEffect(() => { reload().catch(() => {}); }, [reload]);
  const value = useMemo(() => {
    const byId = Object.fromEntries(data.modules.map((m) => [m.id, m]));
    const kids = (appId, parent) => data.modules.filter((m) => m.application_id === appId && m.parent_id === parent);
    const pathOf = (id) => { const p = []; for (let m = byId[id]; m; m = byId[m.parent_id]) p.unshift(m.name); return p; };
    const descendants = (id) => { const s = new Set([id]); for (let n = 0; n < s.size + 1; n++) data.modules.forEach((m) => s.has(m.parent_id) && s.add(m.id)); return s; };
    return { ...data, reload, byId, kids, pathOf, descendants };
  }, [data, reload]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
