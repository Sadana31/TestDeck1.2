const KEY = 'testdeck.session';
export const getSession = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
export const setSession = (s) => { try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch { /* storage blocked */ } };
export const can = (perm) => !!getSession()?.perms?.includes(perm);

async function call(path, method, body) {
  const s = getSession();
  const isFile = body instanceof Blob;
  return fetch('/api' + path, {
    method,
    headers: { ...(s ? { 'x-user': s.userid, 'x-role': s.role } : {}), ...(body ? { 'Content-Type': isFile ? 'application/octet-stream' : 'application/json' } : {}) },
    body: isFile ? body : body && JSON.stringify(body),
  });
}
export async function api(path, method = 'GET', body) {
  const res = await call(path, method, body);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && getSession()) { setSession(null); location.reload(); }
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { data, status: res.status });
  return data;
}
export const upload = (owner, id, file) =>
  api(`/${owner}/${id}/attachments?name=${encodeURIComponent(file.name || 'screenshot.png')}&type=${encodeURIComponent(file.type)}`, 'POST', file);
export async function importXlsx(file) {
  return api('/import', 'POST', file);
}
export async function download(path, filename) {
  const res = await call(path, 'GET');
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Download failed');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await res.blob());
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// Shows API errors to the user instead of failing silently.
export const run = (fn) => async (...args) => { try { return await fn(...args); } catch (e) { alert(e.message); } };
