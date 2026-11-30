import type { CatalogFunction } from './catalog';
import type { CustomOverride, Project, Review, ReviewEvent } from './projectModel';
import type { Desire, Priority } from './types';

/**
 * The working copy. The client's answers (`project.departments`) stay exactly as recorded; the review only holds the
 * changes made afterwards. What vendors see, and what the scores use, is the client's answers WITH those changes applied.
 */
const REQUIRED = new Set<string>(['Must-have', 'Should-have', 'Could-have', 'Nice-to-have']);
export const isRequired = (d: Desire | null | undefined): d is Priority => !!d && REQUIRED.has(d);
export const round2 = (n: number) => Math.round(n * 100) / 100;

export interface WorkingItem {
  department: string; id: string; kind: 'catalog' | 'custom'; module: string; theme: string | null; grouping: string; text: string;
  desire: Priority; clientDesire: Desire | null; clientComment: string; changed: boolean;
}
type FunctionsOf = (department: string) => CatalogFunction[];

export function workingCopy(p: Project, functionsOf: FunctionsOf): WorkingItem[] {
  const out: WorkingItem[] = [];
  for (const d of p.departments) {
    for (const f of functionsOf(d.department)) {
      const id = String(f.id), entry = d.answers[id], clientDesire = entry?.desire ?? null, ov = p.review.desires[d.department]?.[id];
      const desire = ov ?? clientDesire;
      if (isRequired(desire)) out.push({ department: d.department, id, kind: 'catalog', module: f.subModule, theme: f.theme, grouping: f.grouping, text: f.text, desire, clientDesire, clientComment: entry?.comment ?? '', changed: ov !== undefined });
    }
    for (const c of d.custom) {
      const ov = p.review.custom[d.department]?.[c.id];
      const text = (ov?.text ?? c.text).trim(), desire = ov?.desire ?? c.desire;
      const theme = ov?.theme !== undefined ? ov.theme || null : c.theme;
      if (text && isRequired(desire)) out.push({ department: d.department, id: c.id, kind: 'custom', module: 'Others', theme, grouping: '', text, desire, clientDesire: c.desire, clientComment: c.comment, changed: !!ov && Object.keys(ov).length > 0 });
    }
  }
  return out;
}

// ---------- module weights
/** The TFAT weights of the chosen modules, scaled so that they add up to exactly 100. */
export function defaultWeights(departments: string[], tfat: Record<string, number>): Record<string, number> {
  const raw = departments.map(d => (tfat[d] > 0 ? tfat[d] : 1)), sum = raw.reduce((a, b) => a + b, 0);
  const w = raw.map(x => round2((x / sum) * 100));
  if (w.length) { const i = w.indexOf(Math.max(...w)); w[i] = round2(w[i] + (100 - w.reduce((a, b) => a + b, 0))); }
  return Object.fromEntries(departments.map((d, i) => [d, w[i]]));
}
export interface WeightsState { weights: Record<string, number>; edited: boolean; issues: string[]; total: number }
export function weightsState(p: Project, departments: string[], tfat: Record<string, number>): WeightsState {
  const edited = p.review.weightsEdited;
  const weights = edited ? Object.fromEntries(departments.map(d => [d, p.review.weights[d] ?? 0])) : defaultWeights(departments, tfat);
  const total = round2(Object.values(weights).reduce((a, b) => a + b, 0)), issues: string[] = [];
  if (edited && Object.keys(p.review.weights).some(k => !departments.includes(k))) issues.push('The departments changed after you set the weights. Press “Auto-balance” or adjust them.');
  if (Object.values(weights).some(w => !(w > 0 && w <= 100))) issues.push('Every weight must be above 0 and at most 100.');
  if (departments.length && Math.abs(total - 100) > 0.011) issues.push(`Module weights must add up to 100 (now ${total}).`);
  return { weights, edited, issues, total };
}
export function setWeight(p: Project, department: string, value: number, departments: string[], tfat: Record<string, number>): Project {
  const base = weightsState(p, departments, tfat).weights;
  return { ...p, review: { ...p.review, weightsEdited: true, weights: { ...base, [department]: round2(Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 0) } } };
}
export const autoBalance = (p: Project): Project => ({ ...p, review: { ...p.review, weightsEdited: false, weights: {} } });

// ---------- editing the working copy
const clientDesireOf = (p: Project, department: string, id: string): Desire | null => p.departments.find(d => d.department === department)?.answers[id]?.desire ?? null;
const withReview = (p: Project, r: Partial<Review>): Project => ({ ...p, review: { ...p.review, ...r } });

/** Sets the working priority of a function. Setting it back to the client's own value removes the change. */
export function setWorkingDesire(p: Project, department: string, id: string, desire: Desire): Project {
  const mine = { ...(p.review.desires[department] ?? {}) };
  if (desire === clientDesireOf(p, department, id)) delete mine[id]; else mine[id] = desire;
  const desires = { ...p.review.desires, [department]: mine };
  if (!Object.keys(mine).length) delete desires[department];
  return withReview(p, { desires });
}
export function setCustomOverride(p: Project, department: string, id: string, change: CustomOverride): Project {
  const c = p.departments.find(d => d.department === department)?.custom.find(x => x.id === id);
  const next: CustomOverride = { ...(p.review.custom[department]?.[id] ?? {}), ...change };
  if (c) {                                                        // a change equal to the client's own value is not a change
    if (next.text !== undefined && next.text === c.text) delete next.text;
    if (next.desire !== undefined && next.desire === c.desire) delete next.desire;
    if (next.theme !== undefined && (next.theme || null) === c.theme) delete next.theme;
  }
  const mine = { ...(p.review.custom[department] ?? {}) };
  if (Object.keys(next).length) mine[id] = next; else delete mine[id];
  const custom = { ...p.review.custom, [department]: mine };
  if (!Object.keys(mine).length) delete custom[department];
  return withReview(p, { custom });
}
export const resetDepartmentReview = (p: Project, department: string): Project => {
  const desires = { ...p.review.desires }, custom = { ...p.review.custom };
  delete desires[department]; delete custom[department];
  return withReview(p, { desires, custom });
};

// ---------- approval
/** A short fingerprint of everything the review decides. If it changes after approval, the approval no longer applies. */
export function cyrb53(str: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}
export function fingerprint(items: WorkingItem[], weights: Record<string, number>): string {
  // Plain code-point order, so the server (apps-script/Logic.gs publicationFingerprint_) computes exactly the same value.
  return cyrb53(JSON.stringify([items.map(i => [i.department, i.id, i.desire, i.theme ?? '', i.kind === 'custom' ? i.text : '']), Object.keys(weights).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).map(k => [k, weights[k]])]));
}

export interface ReviewState {
  items: WorkingItem[]; departments: string[]; weights: WeightsState; blockers: string[]; fingerprint: string;
  approved: boolean; stale: boolean; changes: number; locked: boolean; version: number;
}
export function reviewState(p: Project, functionsOf: FunctionsOf, tfat: Record<string, number>): ReviewState {
  const items = workingCopy(p, functionsOf), departments = [...new Set(items.map(i => i.department))];
  const weights = weightsState(p, departments, tfat), fp = fingerprint(items, weights.weights), blockers: string[] = [];
  if (p.status === 'archived') blockers.push('This interview is archived. Restore it on Home first.');
  if (p.departments.length === 0) blockers.push('No departments have been added.');
  const draft = p.departments.filter(d => d.status !== 'saved').map(d => d.department);
  if (draft.length) blockers.push(`Save these departments first: ${draft.join(', ')}.`);
  const noWho = p.departments.filter(d => d.status === 'saved' && (!d.interviewer.trim() || !d.interviewedAt)).map(d => d.department);   // the server checks this too
  if (noWho.length) blockers.push(`Type the interviewer and the interview date in: ${noWho.join(', ')}. Then save the department again.`);
  if (!draft.length && !noWho.length && p.departments.length > 0 && !interviewState(p.review.history).finished) blockers.push('Finish the interview first: Interview › Summary › Finish interview.');
  if (p.departments.length > 0 && items.length === 0) blockers.push('Nothing is marked as required, so there is nothing for vendors to answer.');
  for (const d of departments) {
    const n = items.filter(i => i.department === d && i.kind === 'custom' && !i.theme).length;
    if (n) blockers.push(`${n} added requirement${n > 1 ? 's' : ''} in ${d} ${n > 1 ? 'have' : 'has'} no theme. Choose one in the review.`);
  }
  blockers.push(...weights.issues);
  const approved = p.review.status === 'approved' && p.review.approvedFingerprint === fp;
  const changes = Object.values(p.review.desires).reduce((n, m) => n + Object.keys(m).length, 0) + Object.values(p.review.custom).reduce((n, m) => n + Object.keys(m).length, 0);
  return { items, departments, weights, blockers, fingerprint: fp, approved, stale: p.review.status === 'approved' && !approved, changes, locked: p.review.status === 'approved', version: p.review.version };
}
/** What the project looks like again when the server refused an approval (it never reached the server, so nothing is locked there). */
export const withdrawApproval = (p: Project): Project => withReview(p, { status: 'draft', approvedFingerprint: '', approvedAt: '', approvedBy: '',
  history: p.review.history.filter(h => !(h.kind === 'approved' && h.version === p.review.version && h.at === p.review.approvedAt)) });
export const approveReview = (p: Project, fp: string, by: string, now = new Date()): Project =>
  withReview(p, { status: 'approved', approvedFingerprint: fp, approvedAt: now.toISOString(), approvedBy: by,
    history: [...p.review.history, { kind: 'approved', version: p.review.version, at: now.toISOString(), by, reason: '' }] });

// ---------- lock, reopen and versions
/** Once approved, the interview and its review cannot change. Only an admin can reopen it (the server checks this too). */
export const isLocked = (p: Project): boolean => p.review.status === 'approved';

// ---------- the interview itself: finished = the client's answers are frozen
/** Mirror of interviewState_ in apps-script/Logic.gs. */
export function interviewState(history: ReviewEvent[]): { finished: boolean; by: string; at: string } {
  let st = { finished: false, by: '', at: '' };
  for (const e of history) { if (e.kind === 'finished') st = { finished: true, by: e.by, at: e.at }; else if (e.kind === 'interview-reopened') st = { finished: false, by: '', at: '' }; }
  return st;
}
export const isInterviewFinished = (p: Project): boolean => interviewState(p.review.history).finished;
/** The client's answers cannot change once the interview is finished or the review is approved. */
export const isInterviewLocked = (p: Project): boolean => isLocked(p) || isInterviewFinished(p);
/** Why the interview cannot be finished yet (empty = it can). The server checks the same list. */
export function finishProblems(p: Project): string[] {
  const out: string[] = [];
  if (p.departments.length === 0) out.push('no department has been chosen');
  const unsaved = p.departments.filter(d => d.status !== 'saved');
  if (unsaved.length) out.push(`save ${unsaved.map(d => d.department).join(', ')}`);
  const noWho = p.departments.filter(d => d.status === 'saved' && (!d.interviewer.trim() || !d.interviewedAt));
  if (noWho.length) out.push(`type the interviewer and the date in ${noWho.map(d => d.department).join(', ')}`);
  return out;
}
export const finishInterview = (p: Project, by: string, now = new Date()): Project =>
  withReview(p, { history: [...p.review.history, { kind: 'finished', version: p.review.version, at: now.toISOString(), by, reason: '' }] });
/** The server refused to finish the interview: take the line back here too. */
export const withdrawFinish = (p: Project): Project => withReview(p, { history: p.review.history.filter((h, i, a) => !(h.kind === 'finished' && i === a.length - 1)) });
/** True when `next` changes what an approval locks: the client's answers or the review. (Renaming or archiving the hospital is allowed.) */
export const changesLockedContent = (cur: Project, next: Project): boolean => next.departments !== cur.departments || next.review !== cur.review;
/** Applies the review the server returns after an admin reopened it. The reason and the next version are inside it. */
export const withServerReview = (p: Project, review: Review): Project => ({ ...p, review });
/** Version 1 is the original working copy; every reopen makes an "updated" one. Used in tab names, so keep it short. */
export const versionLabel = (v: number): string => (v <= 1 ? 'original' : 'updated');
/** Every version lives in its OWN Google Sheet, so tab names stay the same in each file. */
export const versionName = (base: string, _v?: number): string => base;
export const lastReopen = (p: Project): ReviewEvent | undefined => [...p.review.history].reverse().find(e => (e.kind === 'reopened' || e.kind === 'interview-reopened') && e.version === p.review.version);
