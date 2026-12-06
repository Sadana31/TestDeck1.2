export const stats = { requests: 0, errors: 0, totalMs: 0 };

export const logger = (req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - start;
    stats.requests += 1; stats.totalMs += ms;
    if (res.statusCode >= 500) stats.errors += 1;
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${ms}ms`);
  });
  next();
};

export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const fail = (status, message, extra = {}) => Object.assign(new Error(message), { status, extra });

export const errorHandler = (err, req, res, _next) => {
  const known = {
    '23505': [409, 'That name already exists'],
    '23503': [409, req.method === 'DELETE' ? 'This item is still in use. Remove what is inside or linked to it first.' : 'A linked item no longer exists'],
    '23514': [400, 'Invalid value'], '22P02': [400, 'Invalid input'],
  };
  const [code, message] = known[err.code] || [err.status || 500, err.status ? err.message : 'Server error'];
  if (code >= 500) console.error(err);
  res.status(code).json({ error: message, ...(err.extra || {}) });
};
