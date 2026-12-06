import { useEffect, useMemo } from 'react';
import { api, run, upload } from '../api.js';

const Zone = ({ onFiles, disabled, children }) => (
  <div className="rounded-md border border-dashed border-slate-300 p-2" tabIndex={0}
    onPaste={(e) => !disabled && e.clipboardData.files.length && onFiles([...e.clipboardData.files])}>
    {!disabled && <input type="file" multiple className="text-xs" onChange={(e) => { onFiles([...e.target.files]); e.target.value = ''; }} />}
    {!disabled && <span className="ml-2 text-xs text-slate-400">or click here and paste a screenshot</span>}
    <div className="mt-2 flex flex-wrap gap-2">{children}</div>
  </div>
);
const Thumb = ({ src, name, onRemove, href }) => (
  <div className="w-28 text-xs">
    <a href={href || src} target="_blank" rel="noreferrer" className="block break-all text-brand-600">
      {src && <img src={src} alt="" className="mb-1 h-16 w-28 rounded border object-cover" />}{name}
    </a>
    {onRemove && <button type="button" className="text-red-600" onClick={onRemove}>Remove</button>}
  </div>
);

// Saved files. items come from the parent so one request serves a whole form.
export function Attachments({ owner, id, items, reload, readOnly }) {
  const add = run(async (list) => { for (const f of list) await upload(owner, id, f); await reload(); });
  return (
    <Zone onFiles={add} disabled={readOnly}>
      {items.map((f) => (
        <Thumb key={f.id} name={f.file_name} href={`/api/attachments/${f.id}`} src={f.mime_type.startsWith('image/') ? `/api/attachments/${f.id}` : null}
          onRemove={!readOnly && run(async () => { if (confirm(`Remove ${f.file_name}?`)) { await api(`/attachments/${f.id}`, 'DELETE'); await reload(); } })} />
      ))}
    </Zone>
  );
}

// Files chosen before the item is saved. They upload right after Save.
export function PendingFiles({ files, onChange }) {
  const urls = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => urls.forEach(URL.revokeObjectURL), [urls]);
  return (
    <Zone onFiles={(l) => onChange([...files, ...l])}>
      {files.map((f, i) => <Thumb key={i} name={f.name || 'screenshot.png'} src={f.type.startsWith('image/') ? urls[i] : null} href={urls[i]}
        onRemove={() => onChange(files.filter((_, n) => n !== i))} />)}
    </Zone>
  );
}
