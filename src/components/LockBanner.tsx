import { useState } from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faLock } from '@fortawesome/free-solid-svg-icons';
import { ReopenDialog } from './ReopenDialog';
import type { Project } from '../services/projectModel';
import { interviewState, isLocked } from '../services/review';
import { useAuth } from '../store/useAuth';
import { useSync } from '../services/syncEngine';

/** Shown on every page of an approved (locked) review, or of a finished interview. Admins can reopen it from here. */
export function LockBanner({ project, only }: { project: Project; only?: 'interview' }) {
  const admin = useAuth(s => s.role) === 'admin';
  const synced = useSync(s => s.state === 'synced' && s.pending === 0);
  const [open, setOpen] = useState(false);
  const fin = interviewState(project.review.history);
  if (!isLocked(project) && !fin.finished) return null;
  const scope: 'review' | 'interview' = only === 'interview' ? (fin.finished ? 'interview' : 'review') : (isLocked(project) ? 'review' : 'interview');   // on the Interview pages, reopening the interview also reopens an approval
  const approved = scope === 'review';
  return (
    <div role="status" className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-line border-l-[6px] border-l-ink bg-white p-5">
      <FontAwesomeIcon icon={faLock} className="text-ink" />
      <div className="mr-auto min-w-[240px]">
        {approved ? <>
          <p className="font-semibold">Approved and locked (version {project.review.version})</p>
          <p className="text-sm text-muted">Nothing can be changed here. {admin ? 'As an admin you can reopen it with a written reason.' : 'Only an admin can reopen it, with a written reason.'}</p>
        </> : <>
          <p className="font-semibold">Interview finished{fin.by ? ` by ${fin.by}` : ''}</p>
          <p className="text-sm text-muted">The client’s answers are frozen. Corrections go through Review &amp; Approve in the Evaluation Desk. {admin ? 'As an admin you can reopen the interview with a written reason, for example to add a department.' : 'Only an admin can reopen the interview, with a written reason.'}</p>
        </>}
      </div>
      {admin && <button type="button" disabled={!synced} title={synced ? undefined : 'Wait until the badge says “Saved and synced”'} onClick={() => setOpen(true)}
        className="rounded-xl border border-line px-4 py-2 font-medium hover:bg-surface disabled:opacity-50">{approved ? 'Reopen…' : 'Reopen interview…'}</button>}
      {open && <ReopenDialog project={project} scope={scope} onClose={() => setOpen(false)} />}
    </div>
  );
}
