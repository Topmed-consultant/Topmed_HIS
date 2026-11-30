import { useEffect, useState } from 'react';
import { ErrorPanel } from './ErrorPanel';
import { ApiError } from '../services/api';
import type { Project } from '../services/projectModel';
import { reopenOnServer } from '../services/reopen';
import { useAuth } from '../store/useAuth';
import { toast } from 'sonner';

export const MIN_REASON = 10;
/** Our own dialog (no browser box): an admin writes why the approved review is being reopened. */
export function ReopenDialog({ project, onClose, scope = 'review' }: { project: Project; onClose: () => void; scope?: 'review' | 'interview' }) {
  const token = useAuth(s => s.token) ?? '';
  const [reason, setReason] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState<{ code: string; message: string } | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);
  const ok = reason.trim().length >= MIN_REASON;
  const go = async () => {
    setBusy(true); setErr(null);
    try { await reopenOnServer(project, reason.trim(), token, scope); toast.success(scope === 'interview' ? 'The interview is open again. Finish it again when the changes are done.' : `Reopened as version ${project.review.version + 1}. A new Google Sheet was created and the earlier one is unchanged.`); onClose(); }
    catch (e) { setErr(e instanceof ApiError ? { code: e.code, message: e.message } : { code: 'E-UNKNOWN', message: 'Something went wrong. Try again.' }); }
    finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-labelledby="ro-title" className="w-full max-w-lg rounded-card bg-white p-7 shadow-xl">
        <h2 id="ro-title" className="text-xl font-semibold">{scope === 'interview' ? 'Reopen this interview?' : 'Reopen this review?'}</h2>
        <div className="mb-3 mt-2 h-1 w-12 rounded bg-brand" />
        {scope === 'interview'
          ? <p className="text-muted">The client’s answers can be changed again (for example a new department). If the review was approved, it goes back to draft as a new <b>updated</b> version: finish the interview, approve and publish again. A NEW Google Sheet file is created (“Hospital name - updated v2”) with everything copied, including vendor answers; the work continues there and the first file stays exactly as it is.</p>
          : <p className="text-muted">The approved version stays exactly as it is in its Google Sheet. A NEW Google Sheet file is created (“Hospital name - updated v2”) with everything copied, including vendor answers and the saved comparison. Your changes go into it as a new <b>updated</b> version, which you approve and publish again.</p>}
        <label htmlFor="ro-reason" className="mb-1 mt-4 block text-sm text-muted">Why is it being reopened? (written in the history)</label>
        <textarea id="ro-reason" autoFocus rows={3} maxLength={500} className="w-full rounded-xl border border-line bg-surface px-3 py-2.5" value={reason} onChange={e => setReason(e.target.value)} />
        <p className="mt-1 text-xs text-muted">{reason.trim().length < MIN_REASON ? `At least ${MIN_REASON} characters.` : `${reason.trim().length} / 500`}</p>
        {err && <div className="mt-3"><ErrorPanel title="Could not reopen" code={err.code}><p>{err.message}</p></ErrorPanel></div>}
        <div className="mt-5 flex justify-end gap-3">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-line px-5 py-2.5 font-medium hover:bg-surface disabled:opacity-50">Cancel</button>
          <button type="button" disabled={busy || !ok} onClick={() => void go()} className="rounded-xl bg-brand px-5 py-2.5 font-semibold text-white hover:bg-brand-dark disabled:opacity-50">{busy ? 'Reopening…' : scope === 'interview' ? 'Reopen interview' : 'Reopen'}</button>
        </div>
      </div>
    </div>
  );
}
