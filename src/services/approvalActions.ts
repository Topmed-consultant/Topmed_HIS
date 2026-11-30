import { toast } from 'sonner';
import { ask } from '../lib/confirm';
import type { Project } from './projectModel';
import { approveReview, type ReviewState } from './review';
import { useProjects } from '../store/useProjects';

/** Approve = lock. The review cannot be approved while anything blocks it (for example an added requirement without a theme). */
export async function approveAndLock(project: Project, st: ReviewState, who: string): Promise<boolean> {
  if (st.blockers.length) { toast.warning(st.blockers[0], { id: 'approve-blocked', duration: 7000 }); return false; }
  const ok = await ask({ title: 'Approve and lock this review?', confirmLabel: 'Approve and lock',
    message: 'After approval nothing can be changed: not the client’s answers, not the priorities, not the weights. Only an admin can reopen it, and must write the reason.' });
  if (!ok) return false;
  useProjects.getState().update(project.id, p => approveReview(p, st.fingerprint, who || 'TopMed'));
  toast.success('Review approved and locked. Continue in the Evaluation Desk.');
  return true;
}
