import type { Desire } from './types';

export interface AnswerEntry { desire: Desire | null; comment: string }
export interface CustomRequirement { id: string; text: string; desire: Desire | null; comment: string; theme: string | null }
export interface DepartmentInterview {
  department: string; intervieweeName: string; intervieweeRole: string;
  interviewer: string;                    // who ran THIS department's interview, typed by hand
  interviewedAt: string | null;           // the date of this department's interview, YYYY-MM-DD, typed by hand
  status: 'draft' | 'saved'; savedAt: string | null;
  answers: Record<string, AnswerEntry>;   // keyed by catalog function id
  custom: CustomRequirement[];            // "Others"
}
/** Changes made while reviewing. The client's own answers (`departments`) are never touched by them. */
export interface CustomOverride { text?: string; theme?: string; desire?: Desire }
/** One line of the history: an approval, an admin reopening it (with the reason), the interview being finished, or an admin reopening the interview. */
export interface ReviewEvent { kind: 'approved' | 'reopened' | 'finished' | 'interview-reopened'; version: number; at: string; by: string; reason: string }
export interface Review {
  status: 'draft' | 'approved';
  version: number;                         // 1 = the first working copy ("original"); every reopen makes the next one ("updated")
  history: ReviewEvent[];
  approvedFingerprint: string; approvedAt: string; approvedBy: string;
  weightsEdited: boolean; weights: Record<string, number>;                 // department -> weight (all add up to 100)
  desires: Record<string, Record<string, Desire>>;                          // department -> function id -> working priority
  custom: Record<string, Record<string, CustomOverride>>;                   // department -> added requirement id -> changes
}
export const emptyReview = (): Review => ({ status: 'draft', version: 1, history: [], approvedFingerprint: '', approvedAt: '', approvedBy: '', weightsEdited: false, weights: {}, desires: {}, custom: {} });
export interface Project {
  id: string; hospital: string;
  interviewer: string;                    // who created the record (from the sign-in). Internal: each department has its own interviewer.
  createdAt: string; updatedAt: string; status: 'open' | 'finished' | 'archived';
  departments: DepartmentInterview[];     // the client's answers, in the order the departments were selected
  review: Review;                         // the working copy: what vendors see and what the scores use
}
export interface Issue { code: string; text: string; action?: 'show-unanswered' }

export function newProject(interviewer: string, now = new Date(), id: string = crypto.randomUUID()): Project {
  const t = now.toISOString();
  return { id, hospital: '', interviewer, createdAt: t, updatedAt: t, status: 'open', departments: [], review: emptyReview() };
}
const emptyDepartment = (department: string): DepartmentInterview => ({
  department, intervieweeName: '', intervieweeRole: '', interviewer: '', interviewedAt: null,
  status: 'draft', savedAt: null, answers: {}, custom: [],
});

export const projectLabel = (p: Project) => p.hospital.trim() || 'Untitled hospital';
export const savedCount = (p: Project) => p.departments.filter(d => d.status === 'saved').length;
/** True when removing the department would throw away work. */
export const hasData = (d: DepartmentInterview) =>
  d.status === 'saved' || d.intervieweeName.trim() !== '' || Object.keys(d.answers).length > 0 || d.custom.length > 0;

export function toggleDepartment(p: Project, name: string, on: boolean): Project {
  const has = p.departments.some(d => d.department === name);
  if (on && !has) return { ...p, departments: [...p.departments, emptyDepartment(name)] };
  if (!on && has) return { ...p, departments: p.departments.filter(d => d.department !== name) };
  return p;
}
/** URL-safe id for a department name ("General/ Technical Requirements" -> "general-technical-requirements"). */
export const deptSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function validateSetup(p: Project): Issue[] {
  const issues: Issue[] = [];
  if (!p.hospital.trim()) issues.push({ code: 'E-VAL-02', text: 'Enter the hospital name.' });
  if (!p.departments.length) issues.push({ code: 'E-VAL-02', text: 'Select at least one department.' });
  return issues;
}

// ---------- department interview ----------
type DeptFn = (d: DepartmentInterview) => DepartmentInterview;
const patch = (p: Project, name: string, fn: DeptFn): Project =>
  ({ ...p, departments: p.departments.map(d => (d.department === name ? fn(d) : d)) });
/** Any edit to a saved department makes it a draft again, so "Saved" always means "saved as it is now". */
const touch: DeptFn = d => (d.status === 'draft' ? d : { ...d, status: 'draft', savedAt: null });

export const setInterviewee = (p: Project, name: string, field: 'intervieweeName' | 'intervieweeRole' | 'interviewer' | 'interviewedAt', value: string) =>
  patch(p, name, d => touch({ ...d, [field]: value }));
export const setDesire = (p: Project, name: string, fid: string, desire: Desire) =>
  patch(p, name, d => touch({ ...d, answers: { ...d.answers, [fid]: { desire, comment: d.answers[fid]?.comment ?? '' } } }));
export const setComment = (p: Project, name: string, fid: string, comment: string) =>
  patch(p, name, d => touch({ ...d, answers: { ...d.answers, [fid]: { desire: d.answers[fid]?.desire ?? null, comment } } }));
export const addCustom = (p: Project, name: string, id: string = crypto.randomUUID()) =>
  patch(p, name, d => touch({ ...d, custom: [...d.custom, { id, text: '', desire: null, comment: '', theme: null }] }));
export const updateCustom = (p: Project, name: string, id: string, change: Partial<Omit<CustomRequirement, 'id'>>) =>
  patch(p, name, d => touch({ ...d, custom: d.custom.map(c => (c.id === id ? { ...c, ...change } : c)) }));
export const removeCustom = (p: Project, name: string, id: string) =>
  patch(p, name, d => touch({ ...d, custom: d.custom.filter(c => c.id !== id) }));
export const saveDepartment = (p: Project, name: string, now = new Date()) =>
  patch(p, name, d => ({ ...d, status: 'saved', savedAt: now.toISOString() }));

export function departmentProgress(d: DepartmentInterview, catalogCount: number) {
  const answered = Object.values(d.answers).filter(a => a.desire).length + d.custom.filter(c => c.desire).length;
  return { answered, total: catalogCount + d.custom.length };
}
/** Today's date as YYYY-MM-DD on this computer. */
export const todayLocal = (now = new Date()) => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
function dateProblem(s: string, now: Date): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const real = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === s;
  if (!real || +m![1] < 2000) return 'Interview date is not a valid date.';
  return s > todayLocal(now) ? 'Interview date cannot be in the future.' : '';
}
export function validateDepartment(d: DepartmentInterview, functionIds: string[], now = new Date()): Issue[] {
  const issues: Issue[] = [];
  const missing = [['Interviewee name', d.intervieweeName], ['Interviewee role', d.intervieweeRole], ['Interviewer', d.interviewer], ['Interview date', d.interviewedAt ?? '']].filter(([, v]) => !String(v).trim());
  if (missing.length) issues.push({ code: 'E-VAL-01', text: `Fill in: ${missing.map(([l]) => l).join(', ')}.` });
  if (d.interviewedAt && !missing.some(([l]) => l === 'Interview date')) { const e = dateProblem(d.interviewedAt, now); if (e) issues.push({ code: 'E-VAL-01', text: e }); }
  const un = functionIds.filter(id => !d.answers[id]?.desire).length;
  if (un) issues.push({ code: 'E-VAL-01', action: 'show-unanswered',
    text: `${un} function${un > 1 ? 's' : ''} still need a priority. Choose “Not required” if the client does not need it.` });
  const blank = d.custom.filter(c => !c.text.trim()).length;
  if (blank) issues.push({ code: 'E-VAL-01', text: `${blank} added requirement${blank > 1 ? 's have' : ' has'} no description.` });
  const noPrio = d.custom.filter(c => c.text.trim() && !c.desire).length;
  if (noPrio) issues.push({ code: 'E-VAL-01', text: `${noPrio} added requirement${noPrio > 1 ? 's need' : ' needs'} a priority.` });
  return issues;
}
export const neighbour = (p: Project, name: string, offset: -1 | 1): DepartmentInterview | undefined =>
  p.departments[p.departments.findIndex(d => d.department === name) + offset];

export interface PriorityCounts {
  'Must-have': number; 'Should-have': number; 'Could-have': number; 'Nice-to-have': number;
  'Not required': number; unanswered: number; custom: number;
}
/** Custom ("Others") requirements are counted in the priority totals too, and separately in `custom`. */
export function priorityCounts(d: DepartmentInterview, functionIds: string[]): PriorityCounts {
  const c: PriorityCounts = { 'Must-have': 0, 'Should-have': 0, 'Could-have': 0, 'Nice-to-have': 0, 'Not required': 0, unanswered: 0, custom: d.custom.length };
  const tally = (desire: Desire | null | undefined) => { if (desire) c[desire]++; else c.unanswered++; };
  for (const id of functionIds) tally(d.answers[id]?.desire);
  for (const x of d.custom) tally(x.desire);
  return c;
}

/** What the server stores for a project. The server reports the same numbers back, and the app compares them before it trusts a sync. */
export function countSyncItems(p: Project): { interviews: number; requirements: number; review: number } {
  let requirements = 0;
  for (const d of p.departments) requirements += Object.values(d.answers).filter(a => a.desire || a.comment).length + d.custom.length;
  return { interviews: p.departments.length, requirements, review: reviewRowCount(p.review) };
}
/** Rows the server stores for the review: 6 fixed lines, one per history event, per weight, per changed priority, and per changed field of an added requirement. */
export function reviewRowCount(r: Review): number {
  let n = 6 + r.history.length + Object.keys(r.weights).length;
  for (const m of Object.values(r.desires)) n += Object.keys(m).length;
  for (const m of Object.values(r.custom)) for (const o of Object.values(m)) n += ['text', 'theme', 'desire'].filter(k => (o as Record<string, unknown>)[k] !== undefined).length;
  return n;
}
/** Fills in what older saved interviews do not have yet. */
export function normalizeProject(raw: Project): Project {
  const r: Partial<Review> = raw.review ?? {};
  return {
    ...raw, review: { ...emptyReview(), ...r, version: r.version ?? 1, history: r.history ?? [], weights: r.weights ?? {}, desires: r.desires ?? {}, custom: r.custom ?? {} },
    departments: raw.departments.map(d => ({ ...d, interviewer: d.interviewer ?? '', interviewedAt: d.interviewedAt ? d.interviewedAt.slice(0, 10) : null, custom: d.custom.map(c => ({ ...c, theme: c.theme ?? null })) })),
  };
}

// ---------- archive and conflicts
export const isArchived = (p: Project) => p.status === 'archived';
/** Archiving hides a hospital without deleting anything. It is an ordinary edit, so it syncs to every device. */
export const setArchived = (p: Project, archived: boolean): Project => ({ ...p, status: archived ? 'archived' : 'open' });

export interface DepartmentStat { department: string; status: 'draft' | 'saved'; answered: number; added: number; interviewee: string }
/** A short, catalog-free summary used to compare two versions of the same interview. */
export const departmentStats = (p: Project): DepartmentStat[] => p.departments.map(d => ({
  department: d.department, status: d.status, interviewee: d.intervieweeName, added: d.custom.length,
  answered: Object.values(d.answers).filter(a => a.desire).length + d.custom.filter(c => c.desire).length,
}));
/** "Keep both": this device's version becomes a separate interview, so nothing is lost. */
export function copyForConflict(p: Project, id: string, now = new Date()): Project {
  const base = (p.hospital.trim() || 'Untitled hospital').slice(0, 150);
  return { ...p, id, hospital: `${base} (copy from this device)`, createdAt: now.toISOString(), updatedAt: now.toISOString(), status: 'open' };
}
