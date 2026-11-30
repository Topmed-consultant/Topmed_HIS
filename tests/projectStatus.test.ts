import test from 'node:test';
import assert from 'node:assert/strict';
import { statusChips } from '../src/services/projectStatus.ts';
import { emptyReview, newProject, type Project } from '../src/services/projectModel.ts';

const mk = (f: (p: Project) => Project = p => p): Project => f(newProject('a@topmed.org'));
const labels = (p: Project, live?: Parameters<typeof statusChips>[1]) => statusChips(p, live).map(c => c.label);
const dept = (status: 'saved' | 'draft') => ({ department: 'Lab', status, intervieweeName: '', intervieweeRole: '', interviewer: '', interviewedAt: null, savedAt: null, answers: {}, custom: [] });

test('a new hospital is "Not started"', () => assert.deepEqual(labels(mk()), ['Not started']));
test('an interview in progress shows how many departments are saved', () => {
  const p = mk(x => ({ ...x, departments: [dept('saved'), { ...dept('draft'), department: 'ER' }] }));
  assert.deepEqual(labels(p), ['Interview in progress · 1/2']);
});
test('finished but not approved: awaiting approval; approved shows its version', () => {
  const fin = mk(x => ({ ...x, departments: [dept('saved')], review: { ...emptyReview(), history: [{ kind: 'finished', version: 1, at: '2026-11-01T00:00:00Z', by: 'a', reason: '' }] } }));
  assert.deepEqual(labels(fin), ['Interview finished', 'Awaiting approval']);
  const appr = { ...fin, review: { ...fin.review, status: 'approved' as const, version: 2 } };
  assert.deepEqual(labels(appr), ['Interview finished', 'Approved · v2']);
});
test('a hospital open to vendors shows how many submitted', () => {
  assert.deepEqual(labels(mk(), { published: true, submitted: 2, vendors: 3 }), ['Not started', 'Open to vendors', '2 of 3 vendors submitted']);
  assert.deepEqual(labels(mk(), { published: false, submitted: 2, vendors: 3 }), ['Not started']);
});
