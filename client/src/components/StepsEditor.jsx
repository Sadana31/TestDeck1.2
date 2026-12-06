import { Attachments, PendingFiles } from './Attachments.jsx';

// Steps: { id?, action, expected, _files }. Everything is optional.
export default function StepsEditor({ steps, onChange, attachments = [], reloadAttachments, readOnly }) {
  const set = (i, patch) => onChange(steps.map((s, n) => (n === i ? { ...s, ...patch } : s)));
  return (
    <div className="space-y-3">
      {steps.map((s, i) => (
        <div key={s.id || `n${i}`} className="rounded-md border p-3">
          <div className="mb-2 flex items-center justify-between text-sm font-medium">
            <span>Step {i + 1}</span>
            {!readOnly && <button type="button" className="text-red-600" onClick={() => onChange(steps.filter((_, n) => n !== i))}>Remove step</button>}
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <textarea className="input" rows="2" placeholder="Action (what to do)" value={s.action} disabled={readOnly} onChange={(e) => set(i, { action: e.target.value })} />
            <textarea className="input" rows="2" placeholder="Expected result (optional)" value={s.expected} disabled={readOnly} onChange={(e) => set(i, { expected: e.target.value })} />
          </div>
          <div className="mt-2">
            <div className="mb-1 text-xs text-slate-500">Expected screenshot / attachment (optional)</div>
            {s.id
              ? <Attachments owner="test-steps" id={s.id} items={attachments.filter((a) => a.test_step_id === s.id)} reload={reloadAttachments} readOnly={readOnly} />
              : <PendingFiles files={s._files || []} onChange={(f) => set(i, { _files: f })} />}
          </div>
        </div>
      ))}
      {!readOnly && <button type="button" className="btn" onClick={() => onChange([...steps, { action: '', expected: '', _files: [] }])}>+ Add step</button>}
    </div>
  );
}
