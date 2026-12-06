import { useCallback, useEffect, useState } from 'react';
import { api, can, run, upload } from '../api.js';
import { Attachments, PendingFiles } from './Attachments.jsx';
import ModuleSelect from './ModuleSelect.jsx';
import StepsEditor from './StepsEditor.jsx';
import { REVIEW } from './ui.jsx';

export const emptyCase = (over = {}) => ({ description: '', application_id: null, module_id: null, expected_result: '', status: 'Draft', steps: [], _files: [], ...over });

// Sends a test case (new or existing) and uploads the files chosen before saving.
export async function saveCase(tc) {
  const keep = tc.steps.filter((s) => s.id || s.action.trim() || s.expected.trim() || s._files?.length);
  const saved = await api(tc.id ? `/test-cases/${tc.id}` : '/test-cases', tc.id ? 'PUT' : 'POST',
    { ...tc, steps: keep.map(({ id, action, expected }) => ({ id, action, expected })) });
  for (const f of tc._files || []) await upload('test-cases', saved.id, f);
  for (const [i, s] of keep.entries()) for (const f of s._files || []) await upload('test-steps', saved.steps[i].id, f);
  return saved;
}

export default function TestCaseForm({ initial, onSaved, onClose }) {
  const readOnly = !can('tc.write');
  const [tc, setTc] = useState(initial);
  const [att, setAtt] = useState([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setTc({ ...tc, [key]: e.target.value });

  const loadAtt = useCallback(run(async () => initial.id && setAtt(await api(`/test-cases/${initial.id}/attachments`))), [initial.id]);
  useEffect(() => { loadAtt(); }, [loadAtt]);

  const save = run(async (again) => {
    setBusy(true);
    try {
      const saved = await saveCase(tc);
      await onSaved();
      if (again) { setTc(emptyCase({ application_id: tc.application_id, module_id: tc.module_id })); setMessage(`${saved.tc_code} saved. Enter the next one.`); }
      else onClose();
    } finally { setBusy(false); }
  });

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); save(false); }}>
      {message && <p className="rounded bg-green-50 px-3 py-2 text-sm text-green-800">{message}</p>}
      <fieldset disabled={readOnly} className="space-y-3">
        <label className="block text-sm font-medium">Description *
          <textarea className="input mt-1 font-normal" rows="4" required autoFocus value={tc.description} onChange={set('description')} placeholder="Can be several lines" />
        </label>
        <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
          <div><div className="mb-1 text-sm font-medium">Application / module / sub module *</div>
            <ModuleSelect value={tc} onChange={(v) => setTc({ ...tc, ...v })} /></div>
          <label className="block text-sm font-medium">Status
            <select className="input mt-1 font-normal" value={tc.status} onChange={set('status')}>{REVIEW.map((s) => <option key={s}>{s}</option>)}</select>
          </label>
        </div>
        <input type="text" required className="sr-only" tabIndex={-1} aria-hidden value={tc.application_id || ''} onChange={() => {}} />
        <div>
          <div className="mb-1 text-sm font-medium">Test steps (optional)</div>
          <StepsEditor steps={tc.steps} onChange={(steps) => setTc({ ...tc, steps })} attachments={att} reloadAttachments={loadAtt} readOnly={readOnly} />
        </div>
        <label className="block text-sm font-medium">Overall expected result (optional)
          <textarea className="input mt-1 font-normal" rows="3" value={tc.expected_result} onChange={set('expected_result')} />
        </label>
        <div>
          <div className="mb-1 text-sm font-medium">Atta/SS for the whole test case (optional)</div>
          {tc.id ? <Attachments owner="test-cases" id={tc.id} items={att.filter((a) => a.test_case_id)} reload={loadAtt} readOnly={readOnly} />
            : <PendingFiles files={tc._files} onChange={(_files) => setTc({ ...tc, _files })} />}
        </div>
      </fieldset>
      {!readOnly && (
        <div className="flex justify-end gap-2">
          <button className="btn-primary" disabled={busy}>Save</button>
          {!tc.id && <button type="button" className="btn" disabled={busy} onClick={(e) => e.target.form.reportValidity() && save(true)}>Save and Add</button>}
        </div>
      )}
    </form>
  );
}
