import test from 'node:test';
import assert from 'node:assert/strict';
import { newProject, toggleDepartment, validateSetup, hasData, deptSlug, projectLabel } from '../src/services/projectModel.ts';
import scoring from '../data-private/scoring.json' with { type: 'json' };

const base = () => newProject('sara@topmed.org', new Date('2026-10-29T10:00:00Z'), 'p1');

test('new project starts empty and fails setup validation', () => {
  const p = base();
  assert.equal(projectLabel(p), 'Untitled hospital');
  assert.equal(validateSetup(p).length, 2); // hospital + departments (interviewer is set)
});
test('departments keep selection order, no duplicates, can be removed', () => {
  let p = toggleDepartment(toggleDepartment(base(), 'Lab', true), 'Pharmacy', true);
  p = toggleDepartment(p, 'Lab', true);
  assert.deepEqual(p.departments.map(d => d.department), ['Lab', 'Pharmacy']);
  p = toggleDepartment(p, 'Lab', false);
  assert.deepEqual(p.departments.map(d => d.department), ['Pharmacy']);
});
test('valid setup passes', () => {
  const p = toggleDepartment({ ...base(), hospital: 'Cairo Hospital' }, 'Lab', true);
  assert.deepEqual(validateSetup(p), []);
});
test('hasData protects recorded work', () => {
  const d = toggleDepartment(base(), 'Lab', true).departments[0];
  assert.equal(hasData(d), false);
  assert.equal(hasData({ ...d, intervieweeName: 'Dr Ali' }), true);
  assert.equal(hasData({ ...d, status: 'saved' }), true);
});
test('department slugs are unique for all 18 departments', () => {
  const slugs = scoring.departments.map(d => deptSlug(d.name));
  assert.equal(new Set(slugs).size, slugs.length);
  assert.equal(deptSlug('General/ Technical Requirements'), 'general-technical-requirements');
});
