// Dummy login: the browser sends x-user and x-role headers. This is NOT secure
// authentication; it only decides what the screens and API allow. Replace before real use.
export const ROLES = { admin: 'Admin', creator: 'Create', sprinter: 'Sprints', executor: 'Execute', readonly: 'Read only' };
const ALL = ['tc.write', 'tc.delete', 'struct.write', 'struct.delete', 'sprint.write', 'sprint.delete', 'execute', 'settings'];
const GRANTS = { admin: ALL, creator: ['tc.write', 'tc.delete', 'struct.write'], sprinter: ['sprint.write'], executor: ['execute'], readonly: [] };

export const permsOf = (role) => GRANTS[role] || [];
export const validUser = (u) => /^[A-Za-z0-9_.@-]{1,40}$/.test(u || '');

export const auth = (req, res, next) => {
  const user = req.get('x-user'), role = req.get('x-role');
  if (!validUser(user) || !GRANTS[role]) return res.status(401).json({ error: 'Please log in' });
  req.user = user; req.role = role;
  next();
};
export const need = (perm) => (req, res, next) =>
  permsOf(req.role).includes(perm) ? next() : res.status(403).json({ error: `The ${ROLES[req.role]} role cannot do this` });
