import type { Project } from './projectModel';
import { interviewState, isLocked } from './review.ts';

export type Tone = 'neutral' | 'info' | 'ok' | 'warn';
export interface Chip { label: string; tone: Tone }
/** What Home shows beside each hospital: where it is in the flow, at a glance. `live` = this hospital is open to vendors right now (known only when online). */
export function statusChips(p: Project, live?: { published: boolean; submitted: number; vendors: number }): Chip[] {
  const out: Chip[] = [];
  const fin = interviewState(p.review.history).finished, approved = isLocked(p);
  const saved = p.departments.filter(d => d.status === 'saved').length;
  if (p.departments.length === 0) out.push({ label: 'Not started', tone: 'neutral' });
  else if (fin || approved) out.push({ label: 'Interview finished', tone: 'ok' });
  else out.push({ label: `Interview in progress · ${saved}/${p.departments.length}`, tone: 'info' });
  if (approved) out.push({ label: `Approved · v${p.review.version}`, tone: 'ok' });
  else if (fin) out.push({ label: 'Awaiting approval', tone: 'warn' });
  if (live?.published) {
    out.push({ label: 'Open to vendors', tone: 'info' });
    if (live.submitted > 0) out.push({ label: `${live.submitted}${live.vendors ? ` of ${live.vendors}` : ''} vendor${live.submitted === 1 ? '' : 's'} submitted`, tone: 'ok' });
  }
  return out;
}
