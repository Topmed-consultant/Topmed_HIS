import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreVendor, rankVendors } from '../src/services/scoring.ts';
import scoringJson from '../data-private/scoring.json' with { type: 'json' };

const cfg = { priorityWeights: scoringJson.priorityWeights, answerScores: scoringJson.answerScores, departmentWeights: { Lab: 5, Pharmacy: 3 } } as never;
const weights = { Lab: 60, Pharmacy: 40 };                      // chosen for this hospital, adding up to 100
const reqs = [
  { id: '1', department: 'Lab', theme: 'A', desire: 'Must-have' }, { id: '2', department: 'Lab', theme: 'A', desire: 'Should-have' },
  { id: '3', department: 'Lab', theme: 'B', desire: 'Not required' }, { id: '4', department: 'Pharmacy', theme: 'B', desire: 'Could-have' },
  { id: '5', department: 'Pharmacy', theme: 'B', desire: 'Nice-to-have' },
] as never[];
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('TFAT columns for one vendor, by hand: L, M, N and O of every module, then the total out of 100', () => {
  const r = scoreVendor('X', reqs, { 1: 'Available', 2: 'Partial', 3: 'Available', 4: 'Almost' }, cfg, weights);
  const lab = r.departments.find(d => d.department === 'Lab')!, ph = r.departments.find(d => d.department === 'Pharmacy')!;
  near(lab.total, 5 * 1 + 3 * 0.5); near(lab.max, 8); near(lab.weight, 60); near(lab.score, 60 * (6.5 / 8));      // L = 6.5, M = 8, O = 48.75
  near(ph.total, 2 * 0.8); near(ph.max, 3); near(ph.score, 40 * (1.6 / 3));                                          // 21.333...
  near(r.total, 48.75 + 40 * (1.6 / 3)); assert.equal(r.unanswered, 1);                                              // function 5 has no answer
  assert.deepEqual(lab.themes, { A: 6.5 }); assert.deepEqual(lab.themeMax, { A: 8 });                                // the theme columns add up to L
});
test('a module can never earn more than its weight, and a perfect vendor scores exactly 100', () => {
  const all = { 1: 'Available', 2: 'Available', 4: 'Available', 5: 'Available' } as const, r = scoreVendor('P', reqs, all, cfg, weights);
  for (const d of r.departments) near(d.score, d.weight); near(r.total, 100);
  near(scoreVendor('Z', reqs, {}, cfg, weights).total, 0);
});
test('"Not required" never counts, even if the vendor answered it', () => {
  near(scoreVendor('X', reqs, { 3: 'Available' }, cfg, weights).departments.find(d => d.department === 'Lab')!.max, 8);
});
test('the weights belong to the hospital: another split gives another score, same answers', () => {
  const a = { 1: 'Available', 2: 'Available', 4: 'Not Available', 5: 'Not Available' } as const;
  near(scoreVendor('X', reqs, a, cfg, { Lab: 60, Pharmacy: 40 }).total, 60); near(scoreVendor('X', reqs, a, cfg, { Lab: 25, Pharmacy: 75 }).total, 25);
});
test('weights that do not add up to 100, or a missing weight, fail loudly instead of giving a wrong score', () => {
  assert.throws(() => scoreVendor('X', reqs, {}, cfg, { Lab: 60, Pharmacy: 30 }), /add up to 100/);
  assert.throws(() => scoreVendor('X', reqs, {}, cfg, { Lab: 100 }), /No weight/);
  assert.throws(() => scoreVendor('X', reqs, {}, cfg, { Lab: 100, Pharmacy: 0 }), /No weight/);
});
test('ranking: best first, ties share a rank', () => {
  const all = { 1: 'Available', 2: 'Available', 4: 'Available', 5: 'Available' } as const;
  const ranked = rankVendors([scoreVendor('A', reqs, all, cfg, weights), scoreVendor('B', reqs, {}, cfg, weights), scoreVendor('C', reqs, all, cfg, weights)]);
  assert.deepEqual(ranked.map(r => [r.vendor, r.rank]), [['A', 1], ['C', 1], ['B', 3]]);
});
