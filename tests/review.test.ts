import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../src/services/projectModel.ts';
import * as rv from '../src/services/review.ts';
import { buildPublication, publishBlockers } from '../src/services/publication.ts';

const fn = (id: number, department: string, theme = 'Functionality') => ({ id, department, subModule: 'Sub', theme, grouping: '', text: `Function ${id}`, defaultPriority: null });
const catalog: Record<string, ReturnType<typeof fn>[]> = { Lab: [1, 2, 3, 4].map(i => fn(i, 'Lab')), Pharmacy: [5, 6].map(i => fn(i, 'Pharmacy', 'Integration Capabilities')) };
const functionsOf = (d: string) => catalog[d] ?? [];
const tfat = { Lab: 5, Pharmacy: 3 };

function interview() {
  let p = { ...m.newProject('sara@topmed.org', new Date('2026-11-01T10:00:00Z'), 'p1'), hospital: 'Cairo' };
  p = m.toggleDepartment(m.toggleDepartment(p, 'Lab', true), 'Pharmacy', true);
  p = m.setDesire(m.setDesire(m.setDesire(p, 'Lab', '1', 'Must-have'), 'Lab', '2', 'Should-have'), 'Lab', '3', 'Not required');
  p = m.setDesire(p, 'Pharmacy', '5', 'Could-have');
  p = m.updateCustom(m.addCustom(p, 'Lab', 'c1'), 'Lab', 'c1', { text: 'Barcode printers', desire: 'Should-have' });
  for (const d of ['Lab', 'Pharmacy']) { p = m.setInterviewee(p, d, 'interviewer', 'Sara'); p = m.setInterviewee(p, d, 'interviewedAt', '2026-10-30'); }
  return m.saveDepartment(m.saveDepartment(p, 'Lab'), 'Pharmacy');
}
const state = (p: ReturnType<typeof interview>) => rv.reviewState(p, functionsOf, tfat);
const ids = (p: ReturnType<typeof interview>) => rv.workingCopy(p, functionsOf).map(i => `${i.department}:${i.id}:${i.desire}`);

test('with no review the working copy is exactly what the client asked for', () => {
  assert.deepEqual(ids(interview()), ['Lab:1:Must-have', 'Lab:2:Should-have', 'Lab:c1:Should-have', 'Pharmacy:5:Could-have']);
});
test('review changes only the working copy; the client’s answers are never touched', () => {
  const p = interview(), before = JSON.stringify(p.departments);
  let q = rv.setWorkingDesire(p, 'Lab', '2', 'Not required');                  // drop one
  q = rv.setWorkingDesire(q, 'Lab', '3', 'Must-have');                         // add one the client had refused
  q = rv.setWorkingDesire(q, 'Lab', '1', 'Could-have');                        // change one
  assert.deepEqual(ids(q), ['Lab:1:Could-have', 'Lab:3:Must-have', 'Lab:c1:Should-have', 'Pharmacy:5:Could-have']);
  assert.equal(JSON.stringify(q.departments), before);
  assert.equal(state(q).changes, 3);
});
test('setting a priority back to the client’s own value removes the change', () => {
  const p = rv.setWorkingDesire(interview(), 'Lab', '1', 'Could-have');
  assert.equal(state(p).changes, 1);
  const back = rv.setWorkingDesire(p, 'Lab', '1', 'Must-have');
  assert.equal(state(back).changes, 0); assert.deepEqual(back.review.desires, {});
});
test('added requirements: the theme and wording can be set in the review, and a change equal to the original is dropped', () => {
  let p = rv.setCustomOverride(interview(), 'Lab', 'c1', { theme: 'Integration Capabilities', text: 'Barcode label printers' });
  const c = rv.workingCopy(p, functionsOf).find(i => i.id === 'c1')!;
  assert.deepEqual([c.theme, c.text, c.clientDesire], ['Integration Capabilities', 'Barcode label printers', 'Should-have']);
  p = rv.setCustomOverride(p, 'Lab', 'c1', { theme: '', text: 'Barcode printers' });                    // theme cleared, text back to the original
  assert.deepEqual(p.review.custom, {});                                                                      // both back to the client's own values: no change left
  assert.equal(rv.workingCopy(p, functionsOf).find(i => i.id === 'c1')!.theme, null);
  p = rv.setCustomOverride(p, 'Lab', 'c1', { desire: 'Not required' });
  assert.ok(!ids(p).includes('Lab:c1:Not required') && !ids(p).some(x => x.startsWith('Lab:c1')));        // removed from the working copy
});
test('default weights are the TFAT weights of the chosen modules, scaled to add up to exactly 100', () => {
  assert.deepEqual(rv.defaultWeights(['Lab', 'Pharmacy'], tfat), { Lab: 62.5, Pharmacy: 37.5 });
  assert.deepEqual(rv.defaultWeights(['Lab'], tfat), { Lab: 100 });
  const odd = rv.defaultWeights(['A', 'B', 'C'], { A: 8, B: 7, C: 6 }); assert.equal(Math.round(Object.values(odd).reduce((a, b) => a + b, 0) * 100), 10000);
  const ten = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`D${i}`, [8, 8, 7, 7, 7, 7, 6, 6, 6, 5][i]]));
  assert.equal(Math.round(Object.values(rv.defaultWeights(Object.keys(ten), ten)).reduce((a, b) => a + b, 0) * 100), 10000);   // "if 10 are chosen, the 100 is shared among them"
});
test('weights typed by hand: valid only when each is above 0, at most 100, and the total is 100', () => {
  const deps = ['Lab', 'Pharmacy'];
  let p = rv.setWeight(interview(), 'Lab', 70, deps, tfat);                                                // Pharmacy keeps its default 37.5 -> total 107.5
  assert.match(rv.weightsState(p, deps, tfat).issues.join(' '), /add up to 100 \(now 107.5\)/);
  p = rv.setWeight(p, 'Pharmacy', 30, deps, tfat); assert.deepEqual(rv.weightsState(p, deps, tfat).issues, []);
  assert.match(rv.weightsState(rv.setWeight(p, 'Lab', 100, deps, tfat), deps, tfat).issues.join(' '), /add up to 100/);
  assert.match(rv.weightsState(rv.setWeight(rv.setWeight(p, 'Lab', 0, deps, tfat), 'Pharmacy', 100, deps, tfat), deps, tfat).issues.join(' '), /above 0/);
  assert.match(rv.weightsState(rv.setWeight(p, 'Lab', 250, deps, tfat), deps, tfat).issues.join(' '), /add up to 100/);   // 250 is clamped to 100, so 130 in total
  const balanced = rv.autoBalance(p); assert.deepEqual(rv.weightsState(balanced, deps, tfat).weights, { Lab: 62.5, Pharmacy: 37.5 });
});
test('departments that change after the weights were typed must be rebalanced', () => {
  let p = rv.setWeight(rv.setWeight(interview(), 'Lab', 70, ['Lab', 'Pharmacy'], tfat), 'Pharmacy', 30, ['Lab', 'Pharmacy'], tfat);
  p = m.toggleDepartment(p, 'Pharmacy', false);                                                              // only Lab is left
  assert.match(rv.weightsState(p, ['Lab'], tfat).issues.join(' '), /departments changed/);
});
test('approval belongs to one exact state: any later change makes it stale, going back makes it valid again', () => {
  let p = rv.finishInterview(interview(), 'sara'); p = rv.setCustomOverride(p, 'Lab', 'c1', { theme: 'Functionality' });
  assert.deepEqual(state(p).blockers, []); assert.equal(state(p).approved, false);
  p = rv.approveReview(p, state(p).fingerprint, 'sara', new Date('2026-11-02T00:00:00Z'));
  assert.deepEqual([state(p).approved, state(p).stale], [true, false]);
  const edited = rv.setWorkingDesire(p, 'Lab', '1', 'Could-have');
  assert.deepEqual([state(edited).approved, state(edited).stale], [false, true]);
  assert.equal(state(rv.setWorkingDesire(edited, 'Lab', '1', 'Must-have')).approved, true);                  // restored = still approved
  assert.equal(state(rv.setWeight(p, 'Lab', 70, ['Lab', 'Pharmacy'], tfat)).approved, false);                // weights are part of the approval
  assert.equal(state(m.setDesire(p, 'Pharmacy', '6', 'Must-have')).approved, false);                         // so is a later change to the interview
});
test('publishing is blocked until the review is complete and approved, with a reason for each problem', () => {
  const p = interview();
  assert.match(state(p).blockers.join(' '), /1 added requirement in Lab has no theme/);                     // the reminder the team asked for
  assert.ok(publishBlockers(p, functionsOf, tfat).length > 0);
  const themedOpen = rv.setCustomOverride(p, 'Lab', 'c1', { theme: 'Functionality' });
  assert.deepEqual(publishBlockers(themedOpen, functionsOf, tfat), ['Finish the interview first: Interview › Summary › Finish interview.']);
  const themed = rv.finishInterview(themedOpen, 'sara');
  assert.deepEqual(publishBlockers(themed, functionsOf, tfat), ['Review the working copy and press “Approve and lock” first.']);
  const ok = rv.approveReview(themed, state(themed).fingerprint, 'sara');
  assert.deepEqual(publishBlockers(ok, functionsOf, tfat), []);
  assert.ok(publishBlockers(m.setArchived(ok, true), functionsOf, tfat).some(b => /archived/i.test(b)));
  const draft = { ...ok, departments: ok.departments.map(d => (d.department === 'Pharmacy' ? { ...d, status: 'draft' as const } : d)) };
  assert.ok(publishBlockers(draft, functionsOf, tfat).some(b => /Save these departments first: Pharmacy/.test(b)));
  assert.ok(publishBlockers(m.newProject('x', new Date(), 'e'), functionsOf, tfat).some(b => /No departments/.test(b)));
});
test('the publication comes from the working copy and carries priority and weights for TopMed only', () => {
  let p = rv.setCustomOverride(interview(), 'Lab', 'c1', { theme: 'Integration Capabilities' });
  p = rv.setWorkingDesire(rv.setWorkingDesire(p, 'Lab', '2', 'Not required'), 'Lab', '4', 'Nice-to-have');
  const pub = buildPublication(p, functionsOf, tfat);
  assert.deepEqual(pub.weights, { Lab: 62.5, Pharmacy: 37.5 });
  assert.deepEqual(pub.departments[0].items.map(i => [i.id, i.desire, i.kind, i.theme]),
    [['1', 'Must-have', 'catalog', 'Functionality'], ['4', 'Nice-to-have', 'catalog', 'Functionality'], ['c1', 'Should-have', 'custom', 'Integration Capabilities']]);
  assert.ok(!JSON.stringify(pub).includes('Function 2'));                                                       // dropped in the review: never published
});
test('the review is saved as rows: the count the app expects matches how many rows the server writes', () => {
  assert.equal(m.reviewRowCount(m.emptyReview()), 6);
  let p = rv.setWeight(interview(), 'Lab', 60, ['Lab', 'Pharmacy'], tfat); p = rv.setWeight(p, 'Pharmacy', 40, ['Lab', 'Pharmacy'], tfat);
  p = rv.setWorkingDesire(p, 'Lab', '1', 'Could-have'); p = rv.setCustomOverride(p, 'Lab', 'c1', { theme: 'Functionality', desire: 'Must-have' });
  assert.equal(m.reviewRowCount(p.review), 6 + 2 + 1 + 2);
  assert.equal(m.countSyncItems(p).review, 11);
  assert.equal(m.reviewRowCount({ ...p.review, history: [{ kind: 'approved', version: 1, at: 'x', by: 'y', reason: '' }] }), 12);       // every history event is one more row
});
test('older saved interviews are upgraded: no review, no interviewer, theme missing, timestamps become dates', () => {
  const old: any = { id: 'o', hospital: 'Old', interviewer: 'x', createdAt: 'c', updatedAt: 'u', status: 'open',
    departments: [{ department: 'Lab', intervieweeName: 'A', intervieweeRole: 'B', interviewedAt: '2026-10-29T10:00:00.000Z', status: 'saved', savedAt: null, answers: {}, custom: [{ id: 'c', text: 't', desire: null, comment: '' }] }] };
  const n = m.normalizeProject(old);
  assert.deepEqual([n.review.status, n.departments[0].interviewer, n.departments[0].interviewedAt, n.departments[0].custom[0].theme], ['draft', '', '2026-10-29', null]);
});

// ---------------------------------------------------------------- lock, versions and history
test('approving writes history, locks the interview, and a new version is "updated"', () => {
  const p = interview(), st = state(p);
  assert.equal(rv.isLocked(p), false); assert.equal(st.locked, false); assert.equal(st.version, 1);
  const a = rv.approveReview(p, st.fingerprint, 'Sara', new Date('2026-11-02T10:00:00Z'));
  assert.equal(rv.isLocked(a), true); assert.equal(state(a).locked, true); assert.equal(state(a).approved, true);
  assert.deepEqual(a.review.history, [{ kind: 'approved', version: 1, at: '2026-11-02T10:00:00.000Z', by: 'Sara', reason: '' }]);
  assert.deepEqual([rv.versionLabel(1), rv.versionLabel(2), rv.versionName('Working copy', 1), rv.versionName('Module weights', 3)], ['original', 'updated', 'Working copy', 'Module weights']);
  assert.ok(rv.versionName('Working copy', 12).length <= 31);                 // a valid tab name
});
test('a locked interview refuses changes to the answers and the review, but not to the hospital name or archiving', () => {
  const p = interview(), a = rv.approveReview(p, state(p).fingerprint, 'Sara');
  assert.equal(rv.changesLockedContent(a, m.setDesire(a, 'Lab', '4', 'Must-have')), true);
  assert.equal(rv.changesLockedContent(a, rv.setWeight(a, 'Lab', 70, ['Lab', 'Pharmacy'], tfat)), true);
  assert.equal(rv.changesLockedContent(a, rv.setWorkingDesire(a, 'Lab', '4', 'Could-have')), true);
  assert.equal(rv.changesLockedContent(a, m.toggleDepartment(a, 'Radiology', true)), true);
  assert.equal(rv.changesLockedContent(a, { ...a, hospital: 'Renamed' }), false);
  assert.equal(rv.changesLockedContent(a, m.setArchived(a, true)), false);
});
test('what the server returns after a reopen is applied as it is: draft, next version, the reason in the history', () => {
  const p = interview(), a = rv.approveReview(p, state(p).fingerprint, 'Sara');
  const server = { ...a.review, status: 'draft' as const, approvedFingerprint: '', approvedAt: '', approvedBy: '', version: 2, history: [...a.review.history, { kind: 'reopened' as const, version: 2, at: '2026-11-03T10:00:00Z', by: 'admin', reason: 'Two priorities changed' }] };
  const r = rv.withServerReview(a, server);
  assert.equal(rv.isLocked(r), false); assert.equal(rv.lastReopen(r)?.reason, 'Two priorities changed');
  const again = rv.approveReview(r, state(r).fingerprint, 'Sara'); assert.deepEqual(again.review.history.map(h => [h.kind, h.version]), [['approved', 1], ['reopened', 2], ['approved', 2]]);
  assert.equal(rv.lastReopen(again)?.version, 2);
});
test('the fingerprint does not depend on locale ordering of module names', () => {
  const items = rv.workingCopy(interview(), functionsOf);
  const w1 = { Zeta: 1, alpha: 2, 'Beta/ x': 3, Ärzte: 4 }, w2 = { Ärzte: 4, 'Beta/ x': 3, alpha: 2, Zeta: 1 };
  assert.equal(rv.fingerprint(items, w1), rv.fingerprint(items, w2));
  assert.notEqual(rv.fingerprint(items, w1), rv.fingerprint(items, { ...w1, Zeta: 2 }));
});
test('older saved interviews get version 1 and an empty history', () => {
  const n = m.normalizeProject({ ...interview(), review: { status: 'approved' } as never });
  assert.deepEqual([n.review.version, n.review.history, n.review.status], [1, [], 'approved']);
});

test('a saved department without an interviewer or date blocks approval (the server refuses it too)', () => {
  const p = interview(), bare = { ...p, departments: p.departments.map(d => (d.department === 'Lab' ? { ...d, interviewer: '', interviewedAt: null } : d)) };
  assert.match(state(bare).blockers.join(' '), /interviewer and the interview date in: Lab/);
  assert.equal(state(p).blockers.some(b => /interviewer/.test(b)), false);
});
test('an approval the server refused is withdrawn here: draft again, no approval in the history, the work untouched', () => {
  const p = interview(), a = rv.approveReview(p, state(p).fingerprint, 'Sara', new Date('2026-11-02T10:00:00Z')), w = rv.withdrawApproval(a);
  assert.equal(rv.isLocked(w), false); assert.deepEqual(w.review.history, []); assert.equal(w.review.approvedBy, '');
  assert.deepEqual(w.departments, a.departments);
  const second = rv.approveReview(rv.withServerReview(a, { ...a.review, version: 2, history: [...a.review.history, { kind: 'reopened', version: 2, at: 'x', by: 'admin', reason: 'a reason here' }] }), 'fp', 'Sara', new Date('2026-11-04T10:00:00Z'));
  assert.deepEqual(rv.withdrawApproval(second).review.history.map(h => h.kind + h.version), ['approved1', 'reopened2']);            // only the refused approval is removed
});
