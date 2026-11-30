import test from 'node:test';
import assert from 'node:assert/strict';
import { moduleChart } from '../src/services/moduleChart.ts';

const mk = (id: string, total: number, scores: Record<string, number>) => ({ rank: 0, vendor: { id, name: id }, result: { total, departments: Object.entries(scores).map(([department, score]) => ({ department, score })) } });
const depts = Array.from({ length: 12 }, (_, i) => `D${i + 1}`);
const ev = {
  departments: depts, weights: Object.fromEntries(depts.map(d => [d, 5])),
  ranked: [mk('A', 90, Object.fromEntries(depts.map((d, i) => [d, i === 11 ? 5 : 1]))), mk('B', 80, Object.fromEntries(depts.map((d, i) => [d, i === 11 ? 4 : 2]))),
    mk('C', 70, Object.fromEntries(depts.map(d => [d, 1]))), mk('D', 60, Object.fromEntries(depts.map(d => [d, 5])))]
} as any;

test('chart uses the top three vendors by total, the same in every module', () => {
  const c = moduleChart(ev, 'all');
  assert.deepEqual(c.vendors.map(v => v.id), ['A', 'B', 'C']); assert.equal(c.rows.length, 12); assert.equal(c.hidden, 0);
  assert.deepEqual(c.rows[0].scores, [1, 2, 1]); assert.equal(c.rows[0].weight, 5);
});
test('top 10 keeps the modules where the shown vendors earned the most points, highest first', () => {
  const c = moduleChart(ev, 'top10');
  assert.equal(c.rows.length, 10); assert.equal(c.hidden, 2); assert.equal(c.rows[0].module, 'D12');
  assert.equal(c.vendors.length, 3);
});
test('fewer than 10 modules: nothing is hidden; fewer than 3 vendors: only those', () => {
  const small = { ...ev, departments: ['D1', 'D2'], ranked: ev.ranked.slice(0, 1) };
  const c = moduleChart(small, 'top10'); assert.equal(c.rows.length, 2); assert.equal(c.vendors.length, 1);
});
