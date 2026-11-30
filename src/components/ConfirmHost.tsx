import { useEffect } from 'react';
import { useConfirmStore } from '../lib/confirm';

export function ConfirmHost() {
  const req = useConfirmStore(s => s.req);
  const close = (ok: boolean) => { req?.resolve(ok); useConfirmStore.setState({ req: null }); };
  useEffect(() => {
    if (!req) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { req.resolve(false); useConfirmStore.setState({ req: null }); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [req]);
  if (!req) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={e => { if (e.target === e.currentTarget) close(false); }}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="cf-title" aria-describedby="cf-msg" className="w-full max-w-md rounded-card bg-white p-7 shadow-xl">
        <h2 id="cf-title" className="text-xl font-semibold">{req.title}</h2>
        <div className="mb-3 mt-2 h-1 w-12 rounded bg-brand" />
        <p id="cf-msg" className="text-muted">{req.message}</p>
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={() => close(false)} className="rounded-xl border border-line px-5 py-2.5 font-medium hover:bg-surface">Cancel</button>
          <button type="button" autoFocus onClick={() => close(true)}
            className={`rounded-xl px-5 py-2.5 font-semibold text-white ${req.danger ? 'bg-ink hover:bg-black' : 'bg-brand hover:bg-brand-dark'}`}>{req.confirmLabel ?? 'Continue'}</button>
        </div>
      </div>
    </div>
  );
}
