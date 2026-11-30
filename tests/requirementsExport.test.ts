import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../src/services/projectModel.ts';
import { buildRequirementsWorkbook, fmtDate, requirementsFileName, sheetName } from '../src/services/requirementsExport.ts';

const fn = (id: number, department: string) => ({ id, department, subModule: 'Sub', theme: 'Functionality', grouping: '', text: `Function ${id}`, defaultPriority: null });
const catalog: Record<string, ReturnType<typeof fn>[]> = { Lab: [1, 2, 3, 4].map(i => fn(i, 'Lab')), 'General/ Technical Requirements': [fn(10, 'General/ Technical Requirements')] };
const functionsOf = (d: string) => catalog[d] ?? [];
const now = new Date('2026-10-30T12:00:00Z');

function project() {
  let p = { ...m.newProject('Sara', new Date('2026-10-29T10:00:00Z'), 'p1'), hospital: 'Cairo / Hospital' };
  p = m.toggleDepartment(m.toggleDepartment(p, 'Lab', true), 'General/ Technical Requirements', true);
  for (const [f, v] of [['intervieweeName', 'Dr Ali'], ['intervieweeRole', 'Head'], ['interviewer', 'Omar'], ['interviewedAt', '2026-10-20']] as const) p = m.setInterviewee(p, 'Lab', f, v);
  p = m.setDesire(p, 'Lab', '1', 'Must-have'); p = m.setComment(p, 'Lab', '1', 'urgent');
  p = m.setDesire(p, 'Lab', '2', 'Not required'); p = m.setDesire(p, 'Lab', '3', 'Nice-to-have');            // function 4 stays unanswered
  return m.updateCustom(m.addCustom(p, 'Lab', 'c1'), 'Lab', 'c1', { text: 'Barcode printers', desire: 'Should-have', theme: 'Integration Capabilities' });
}

test('the clean copy: two tabs, only what the client asked for, exactly as recorded', () => {
  const wb = buildRequirementsWorkbook(project(), functionsOf, undefined, now);
  assert.deepEqual(wb.sheets.map(s => s.name), ['Interview info', 'Client answers']);
  const a = wb.sheets[1];
  assert.deepEqual(a.rows.map(r => r[1]), [1, 3, 'OTH-1']);
  assert.deepEqual(a.rows[0], ['Lab', 1, 'Sub', 'Functionality', 'Function 1', 'Must-have', 'urgent']);
  assert.deepEqual(a.rows[2], ['Lab', 'OTH-1', 'Others', 'Integration Capabilities', 'Barcode printers', 'Should-have', '']);
});
test('the interview info shows who ran each department and when, typed by hand', () => {
  const info = buildRequirementsWorkbook(project(), functionsOf, undefined, now).sheets[0];
  assert.deepEqual(info.columns.slice(0, 6).map(c => c.header), ['Department', 'Interviewer', 'Interviewee', 'Role', 'Interview date', 'Status']);
  assert.deepEqual(info.rows[0].slice(0, 6), ['Lab', 'Omar', 'Dr Ali', 'Head', '20 Oct 2026', 'Draft']);
  assert.deepEqual(info.rows[0].slice(6), [1, 1, 0, 1, 1, 1, 1]);                    // Must, Should (the added one), Could, Nice, Not required, Unanswered, Added
  assert.deepEqual(info.rows[1].slice(1, 5), ['', '', '', '']);                       // nothing typed yet: nothing invented
});
test('typed dates are plain days: no time zone can move them', () => { assert.equal(fmtDate('2026-11-04'), '4 Nov 2026'); assert.equal(fmtDate(null), ''); });
test('sheet names are valid Excel names and unique; file name is safe', () => {
  const used = new Set<string>();
  assert.equal(sheetName('A very long department name that exceeds the limit', used).length, 31);
  assert.notEqual(sheetName('Lab', used), sheetName('Lab', used));
  assert.equal(sheetName('General/ Technical Requirements', new Set()), 'General Technical Requirements');
  assert.equal(buildRequirementsWorkbook(project(), functionsOf, undefined, now).fileName, 'TopMed_Requirements_Cairo_Hospital_2026-10-30.xlsx');
  assert.equal(requirementsFileName(m.newProject('x', now, 'id'), now), 'TopMed_Requirements_Untitled_hospital_2026-10-30.xlsx');
});
test('exporting one department keeps the info tab but only that department', () => {
  const wb = buildRequirementsWorkbook(project(), functionsOf, ['Lab'], now);
  assert.equal(wb.sheets[0].rows.length, 1); assert.ok(wb.sheets[1].rows.every(r => r[0] === 'Lab'));
});

import { buildWorkingCopySheets } from '../src/services/requirementsExport.ts';
import { approveReview, reviewState as rs } from '../src/services/review.ts';
test('working copy sheets show the review and the weights, with a live total', () => {
  let p = project();
  p = { ...p, review: { ...p.review, desires: { Lab: { 3: 'Could-have' } } } };
  const tfat = { Lab: 10, 'General/ Technical Requirements': 5 };
  p = approveReview(p, rs(p, functionsOf, tfat).fingerprint, 'Sara', new Date('2026-11-02T10:00:00Z'));
  const [w, mw] = buildWorkingCopySheets(p, functionsOf, tfat);
  assert.deepEqual([w.name, mw.name], ['Working copy', 'Module weights']);
  assert.match(String(w.notes![0][1]), /^EDITED/); assert.match(String(w.notes![3][1]), /Approved by Sara on 2 Nov 2026/);
  assert.ok(w.rows.length === 3 && w.rows.every(r => r.length === w.columns.length));
  assert.deepEqual(w.rows[1].slice(5, 8), ['Nice-to-have', 'Could-have', 'Yes']);            // function 3: client said Nice, review made it Could
  assert.deepEqual(mw.rows[0], ['Lab', 10, 100]);                                             // only modules with required functions share the 100
  assert.deepEqual(mw.rows[1][2], { f: '=SUM(C2:C2)' });
  assert.equal(buildWorkingCopySheets({ ...p, review: { ...p.review, desires: {} } }, functionsOf, tfat)[0].notes![3][1], 'Changed after approval: needs approving again');
});
