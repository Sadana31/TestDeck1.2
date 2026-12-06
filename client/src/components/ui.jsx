const COLORS = { Draft: 'bg-slate-100 text-slate-700', 'In Review': 'bg-amber-100 text-amber-800', Reviewed: 'bg-green-100 text-green-800',
  Pass: 'bg-green-100 text-green-800', Fail: 'bg-red-100 text-red-800', Blocked: 'bg-amber-100 text-amber-800',
  Running: 'bg-blue-100 text-blue-800', 'Not Run': 'bg-slate-100 text-slate-700', 'Not Started': 'bg-slate-100 text-slate-700',
  'In Progress': 'bg-blue-100 text-blue-800', Completed: 'bg-green-100 text-green-800' };
export const REVIEW = ['Draft', 'In Review', 'Reviewed'];
export const RUN = ['Not Run', 'Running', 'Pass', 'Fail', 'Blocked'];

export const Badge = ({ value }) => (
  <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${COLORS[value] || ''}`}>{value}</span>
);

export const Modal = ({ title, onClose, children, size = 'max-w-2xl' }) => (
  <div className="fixed inset-0 z-10 flex items-start justify-center overflow-y-auto bg-slate-900/50 p-4">
    <div className={`card my-4 w-full ${size} shadow-xl`} role="dialog" aria-label={title}>
      <div className="mb-3 flex justify-between">
        <h2 className="text-lg font-semibold">{title}</h2>
        <button className="btn" onClick={onClose}>Close</button>
      </div>
      {children}
    </div>
  </div>
);
