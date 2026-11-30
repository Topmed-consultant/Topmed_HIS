/**
 * The five stages of an evaluation, in the order TopMed works through them. Pure, so it is tested in Node.
 * A stage never depends on whether the hospital is open to vendors right now: vendor answers that already arrived
 * stay available to check, compare and save even after publishing is stopped.
 */
export type StepKey = 'review' | 'publish' | 'answers' | 'results' | 'save';
export type StepState = 'done' | 'ready' | 'todo' | 'blocked';
export interface DeskContext {
  finished: boolean;                     // the interview is finished (client answers frozen)
  approved: boolean; blockers: string[]; changes: number;
  published: boolean;                    // this hospital is the one open to vendors right now
  submitted: number; vendors: number;    // vendors that submitted (ever, from this hospital's own data) / active vendors that exist
  reviewed: number;                      // submitted vendors TopMed marked as reviewed
  corrected: number;                     // vendor answers TopMed corrected
  comparisonSaved: boolean;              // the comparison was written to the hospital's Google Sheet
}
export interface DeskStep { key: StepKey; title: string; state: StepState; note: string }

export const STEP_KEYS: StepKey[] = ['review', 'publish', 'answers', 'results', 'save'];
export const isStepKey = (v: string | null): v is StepKey => !!v && (STEP_KEYS as string[]).includes(v);

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

export function deskSteps(c: DeskContext): DeskStep[] {
  const review: DeskStep = c.approved
    ? { key: 'review', title: 'Review & Approve', state: 'done', note: 'Approved and locked' }
    : !c.finished ? { key: 'review', title: 'Review & Approve', state: 'blocked', note: 'Finish the interview first' }
    : { key: 'review', title: 'Review & Approve', state: 'ready', note: c.blockers[0] ?? (c.changes ? `${plural(c.changes, 'change')} from the client’s answers` : 'Check priorities, weights and themes') };
  const closedWithAnswers = !c.published && c.submitted > 0;
  const publish: DeskStep = c.published
    ? (c.approved ? { key: 'publish', title: 'Publish', state: 'done', note: 'Open to vendors' } : { key: 'publish', title: 'Publish', state: 'blocked', note: 'Approve again, then publish the changes' })
    : closedWithAnswers ? { key: 'publish', title: 'Publish', state: 'done', note: 'Closed to vendors · their answers are kept' }
    : c.approved ? { key: 'publish', title: 'Publish', state: 'ready', note: 'Send the approved list to vendors' }
    : { key: 'publish', title: 'Publish', state: 'todo', note: 'Approve the review first' };
  const waiting = c.published && c.submitted === 0;
  const unreviewed = c.submitted - c.reviewed;
  const answers: DeskStep = c.submitted === 0
    ? { key: 'answers', title: 'Vendor answers', state: 'todo', note: waiting ? 'Waiting for vendors to submit' : 'Opens after a vendor submits' }
    : unreviewed <= 0
      ? { key: 'answers', title: 'Vendor answers', state: 'done', note: `All ${c.submitted} reviewed${c.corrected ? ` · ${plural(c.corrected, 'correction')}` : ''}` }
      : { key: 'answers', title: 'Vendor answers', state: 'ready', note: `${c.submitted} of ${c.vendors || c.submitted} submitted · ${unreviewed} to review${c.corrected ? ` · ${plural(c.corrected, 'correction')}` : ''}` };
  const results: DeskStep = c.submitted > 0 ? { key: 'results', title: 'Compare', state: 'ready', note: 'Scores and ranking' } : { key: 'results', title: 'Compare', state: 'todo', note: 'Needs a submitted vendor' };
  const save: DeskStep = c.comparisonSaved ? { key: 'save', title: 'Save comparison', state: 'done', note: 'Written to the hospital’s Google Sheet' }
    : c.submitted > 0 ? { key: 'save', title: 'Save comparison', state: 'ready', note: 'Write it to the hospital’s Google Sheet' } : { key: 'save', title: 'Save comparison', state: 'todo', note: 'Needs a submitted vendor' };
  return [review, publish, answers, results, save];
}

/** Overall progress for the bar at the top: finished stages out of five, as a whole percentage. Compare counts once the answers are reviewed. */
export function deskProgress(steps: DeskStep[]): { done: number; total: number; percent: number } {
  const byKey = Object.fromEntries(steps.map(s => [s.key, s])) as Record<StepKey, DeskStep>;
  const done = steps.filter(s => s.state === 'done').length + (byKey.results.state === 'ready' && byKey.answers.state === 'done' ? 1 : 0);
  return { done, total: steps.length, percent: Math.round((done / steps.length) * 100) };
}

/** The stage to open when the address has none: the first one that is ready, otherwise the first one not done. */
export function firstOpenStep(steps: DeskStep[]): StepKey {
  return (steps.find(s => s.state === 'ready') ?? steps.find(s => s.state !== 'done') ?? steps[0]).key;
}
