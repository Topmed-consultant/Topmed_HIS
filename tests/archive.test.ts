import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../src/services/projectModel.ts';
import * as rv from '../src/services/review.ts';
import { publishBlockers } from '../src/services/publication.ts';

const fn = (id: number, department: string) => ({ id, department, subModule: 'S', theme: 'Functionality', grouping: '', text: `f${id}`, defaultPriority: null });
const functionsOf = (d: string) => [1, 2, 3].map(i => fn(i, d));
const tfat = { Lab: 5, Pharmacy: 3 };
const base = () => {
  let p = { ...m.newProject('sara', new Date('2026-10-29T10:00:00Z'), 'p1'), hospital: 'Cairo Hospital' };
  p = m.toggleDepartment(m.toggleDepartment(p, 'Lab', true), 'Pharmacy', true);
  p = m.setDesire(m.setDesire(p, 'Lab', '1', 'Must-have'), 'Lab', '2', 'Not required');
  p = m.updateCustom(m.addCustom(p, 'Lab', 'c1'), 'Lab', 'c1', { text: 'x', desire: 'Could-have', theme: 'Functionality' });
  for (const d of ['Lab', 'Pharmacy']) { p = m.setInterviewee(p, d, 'interviewer', 'Sara'); p = m.setInterviewee(p, d, 'interviewedAt', '2026-10-30'); }
  return m.saveDepartment(m.saveDepartment(p, 'Lab'), 'Pharmacy');
};
test('archiving is a reversible edit and changes nothing else', () => {
  const p = base(), a = m.setArchived(p, true);
  assert.equal(m.isArchived(a), true); assert.deepEqual({ ...a, status: 'open' }, p);
  assert.equal(m.isArchived(m.setArchived(a, false)), false);
});
test('an archived interview cannot be published', () => {
  const p = rv.finishInterview(base(), 'sara'), ok = rv.approveReview(p, rv.reviewState(p, functionsOf, tfat).fingerprint, 'sara');
  assert.deepEqual(publishBlockers(ok, functionsOf, tfat), []);
  assert.ok(publishBlockers(m.setArchived(ok, true), functionsOf, tfat).some(b => /archived/i.test(b)));
});
test('department stats summarise a version without needing the function list', () => {
  const s = m.departmentStats(base());
  assert.deepEqual(s.map(d => [d.department, d.status, d.answered, d.added]), [['Lab', 'saved', 3, 1], ['Pharmacy', 'saved', 0, 0]]);
});
test('"keep both" makes an independent copy: new id, clear name, fresh times, the review travels with it', () => {
  const p = m.setArchived(base(), true), c = m.copyForConflict(p, 'new-id', new Date('2026-11-02T08:00:00Z'));
  assert.deepEqual([c.id, c.hospital, c.status, c.createdAt, c.updatedAt], ['new-id', 'Cairo Hospital (copy from this device)', 'open', '2026-11-02T08:00:00.000Z', '2026-11-02T08:00:00.000Z']);
  assert.deepEqual(c.departments, p.departments); assert.deepEqual(c.review, p.review); assert.equal(p.id, 'p1');
  assert.equal(m.copyForConflict({ ...p, hospital: 'h'.repeat(200) }, 'x').hospital.length <= 200, true);   // the server accepts at most 200 characters
});
