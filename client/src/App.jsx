import { useEffect, useState } from 'react';
import { api, can, getSession, setSession } from './api.js';
import { StructureProvider } from './structure.jsx';
import Login from './pages/Login.jsx';
import TestCases from './pages/TestCases.jsx';
import Execution from './pages/Execution.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Monitoring from './pages/Monitoring.jsx';
import Settings from './pages/Settings.jsx';

const PAGES = { 'test-cases': 'Test Cases', execution: 'Sprints & Execution', dashboard: 'Dashboard', monitoring: 'Monitoring', settings: 'Settings' };
const current = () => (PAGES[location.hash.slice(1)] ? location.hash.slice(1) : 'test-cases');

export default function App() {
  const [session, setSess] = useState(getSession());
  const [info, setInfo] = useState({ company_name: 'TestDeck', roles: {} });
  const [page, setPage] = useState(current);
  const [error, setError] = useState('');

  useEffect(() => { api('/settings').then(setInfo).catch(() => setError('Cannot reach the server. Is "npm start" running in the server folder?')); }, []);
  useEffect(() => { document.title = info.company_name; }, [info.company_name]);
  useEffect(() => {
    const onHash = () => setPage(current());
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  if (error) return <p className="m-8 rounded bg-red-50 p-4 text-red-800">{error}</p>;
  if (!session) return <Login company={info.company_name} roles={info.roles} onLogin={setSess} />;

  const tabs = Object.keys(PAGES).filter((k) => k !== 'settings' || can('settings'));
  const Page = { 'test-cases': TestCases, execution: Execution, dashboard: Dashboard, monitoring: Monitoring }[page];
  return (
    <StructureProvider>
      <header className="flex flex-wrap items-center gap-6 bg-slate-800 px-6 py-3 text-white">
        <span className="text-lg font-bold">{info.company_name}</span>
        <nav className="flex flex-wrap gap-1">
          {tabs.map((key) => <a key={key} href={'#' + key} className={`rounded-md px-3 py-1.5 text-sm ${page === key ? 'bg-brand-600' : 'hover:bg-slate-700'}`}>{PAGES[key]}</a>)}
        </nav>
        <span className="ml-auto text-sm">{session.userid} · {info.roles[session.role] || session.role}
          <button className="ml-3 underline" onClick={() => { setSession(null); setSess(null); }}>Log out</button></span>
      </header>
      <main className="mx-auto max-w-[96rem] p-4 sm:p-6">
        {page === 'settings' ? <Settings company={info.company_name} onCompany={(n) => setInfo({ ...info, company_name: n })} /> : <Page />}
      </main>
    </StructureProvider>
  );
}
