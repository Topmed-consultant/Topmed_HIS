import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../src/services/projectModel.ts';

const proj = () => {
  let p = { ...m.newProject('sara', new Date('2026-10-29T10:00:00Z'), 'p1'), hospital: 'H' };
  p = m.toggleDepartment(m.toggleDepartment(p, 'Lab', true), 'Pharmacy', true);
  return p;
};
const lab = (p: ReturnType<typeof proj>) => p.departments.find(d => d.department === 'Lab')!;
const ids = ['1', '2', '3'];
const today = new Date(2026, 10, 4);     // 4 November 2026

test('validation lists every problem; comment alone does not count as answered', () => {
  let p = m.setComment(proj(), 'Lab', '1', 'maybe next year');
  const issues = m.validateDepartment(lab(p), ids, today);
  assert.equal(issues.length, 2);
  assert.equal(issues[0].text, 'Fill in: Interviewee name, Interviewee role, Interviewer, Interview date.');
  assert.match(issues[1].text, /^3 functions still need a priority/);
  assert.equal(issues[1].action, 'show-unanswered');
  for (const [f, v] of [['intervieweeName', 'Dr Ali'], ['intervieweeRole', 'Head of Lab'], ['interviewer', 'Sara'], ['interviewedAt', '2026-11-03']] as const) p = m.setInterviewee(p, 'Lab', f, v);
  for (const id of ids) p = m.setDesire(p, 'Lab', id, id === '3' ? 'Not required' : 'Must-have');
  assert.deepEqual(m.validateDepartment(lab(p), ids, today), []);
});
test('the interviewer and the date are typed per department: never filled in automatically, and they stay as typed', () => {
  let p = proj();
  assert.deepEqual([lab(p).interviewer, lab(p).interviewedAt], ['', null]);                       // opening a hospital or a department records nothing
  p = m.setInterviewee(m.setInterviewee(p, 'Lab', 'interviewer', 'Sara'), 'Lab', 'interviewedAt', '2026-10-20');
  p = m.setInterviewee(p, 'Pharmacy', 'interviewer', 'Omar');
  assert.deepEqual(p.departments.map(d => [d.department, d.interviewer, d.interviewedAt]), [['Lab', 'Sara', '2026-10-20'], ['Pharmacy', 'Omar', null]]);
  assert.equal(p.interviewer, 'sara', 'the hospital record keeps its creator, only for the audit');
});
test('the interview date must be a real date and not in the future', () => {
  const dep = (d: string) => ({ ...lab(m.setInterviewee(m.setInterviewee(m.setInterviewee(m.setInterviewee(proj(), 'Lab', 'intervieweeName', 'A'), 'Lab', 'intervieweeRole', 'B'), 'Lab', 'interviewer', 'C'), 'Lab', 'interviewedAt', d)) });
  const text = (d: string) => m.validateDepartment(dep(d), [], today).map(i => i.text).join('|');
  assert.equal(text('2026-11-04'), ''); assert.equal(text('2026-10-01'), '');                     // today and the past are fine
  assert.match(text('2026-11-05'), /cannot be in the future/);
  assert.match(text('2026-02-30'), /not a valid date/); assert.match(text('4/11/2026'), /not a valid date/); assert.match(text('1999-01-01'), /not a valid date/);
});
test('custom requirements are validated', () => {
  let p = m.addCustom(proj(), 'Lab', 'c1');
  assert.match(m.validateDepartment(lab(p), [], today).map(i => i.text).join('|'), /no description/);
  p = m.updateCustom(p, 'Lab', 'c1', { text: 'Barcode printers' });
  assert.match(m.validateDepartment(lab(p), [], today).map(i => i.text).join('|'), /needs a priority/);
  p = m.updateCustom(p, 'Lab', 'c1', { desire: 'Should-have' });
  assert.ok(!m.validateDepartment(lab(p), [], today).some(i => /added requirement/.test(i.text)));
  assert.equal(lab(m.removeCustom(p, 'Lab', 'c1')).custom.length, 0);
});
test('editing a saved department makes it a draft again', () => {
  let p = m.saveDepartment(m.setDesire(proj(), 'Lab', '1', 'Must-have'), 'Lab', new Date('2026-10-30T10:00:00Z'));
  assert.equal(lab(p).status, 'saved');
  p = m.setDesire(p, 'Lab', '2', 'Could-have');
  assert.equal(lab(p).status, 'draft'); assert.equal(lab(p).savedAt, null);
});
test('progress and navigation', () => {
  let p = m.setDesire(m.setDesire(proj(), 'Lab', '1', 'Must-have'), 'Lab', '2', 'Not required');
  p = m.setComment(p, 'Lab', '3', 'note only');
  p = m.updateCustom(m.addCustom(p, 'Lab', 'c1'), 'Lab', 'c1', { text: 'x', desire: 'Nice-to-have' });
  assert.deepEqual(m.departmentProgress(lab(p), 3), { answered: 3, total: 4 });
  assert.equal(m.neighbour(p, 'Lab', 1)?.department, 'Pharmacy');
  assert.equal(m.neighbour(p, 'Lab', -1), undefined);
});
