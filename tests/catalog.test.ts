import test from 'node:test';
import assert from 'node:assert/strict';
import { setCatalog, functionsOf, lookupFunction, getDepartments, getScoring } from '../src/services/catalog.ts';

const fn = (id: number, department: string, subModule = 'S') => ({ id, department, subModule, theme: 'T', grouping: '', text: `f${id}`, defaultPriority: null });
const data = { version: 'v1', functions: [fn(1, 'Lab', 'B'), fn(2, 'Lab', 'A'), fn(3, 'Pharmacy'), fn(4, 'Radiology')],
  scoring: { priorityWeights: { 'Must-have': 5 }, answerScores: { Available: 1 }, departmentWeights: { Lab: 5, Pharmacy: 5, Radiology: 8 } } };

test('before anything is loaded the lookups are safely empty', () => {
  assert.deepEqual(functionsOf('Lab'), []); assert.equal(lookupFunction('1'), undefined); assert.deepEqual(getDepartments(), []);
});
test('loaded catalog: lookups, department list sorted by weight then name, with counts and sub-modules', () => {
  setCatalog(data);
  assert.deepEqual(functionsOf('Lab').map(f => f.id), [1, 2]); assert.equal(lookupFunction('3')?.department, 'Pharmacy'); assert.deepEqual(functionsOf('Nope'), []);
  assert.deepEqual(getDepartments().map(d => [d.name, d.weight, d.functionCount]), [['Radiology', 8, 1], ['Lab', 5, 2], ['Pharmacy', 5, 1]]);
  assert.deepEqual(getDepartments()[1].subModules, ['A', 'B']); assert.equal(getScoring().priorityWeights['Must-have'], 5);
});
test('a newer catalog fully replaces the old one', () => {
  setCatalog({ ...data, version: 'v2', functions: [fn(9, 'Lab')] });
  assert.deepEqual(functionsOf('Lab').map(f => f.id), [9]); assert.equal(lookupFunction('1'), undefined);
});
