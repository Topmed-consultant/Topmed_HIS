import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { buildEvaluation, buildFinalReport, reportFileName, unreviewedVendors, type ServerResults } from '../src/services/evaluation.ts';
import scoring from '../data-private/scoring.json' with { type: 'json' };

const cfg = { priorityWeights: scoring.priorityWeights, answerScores: scoring.answerScores, departmentWeights: { Lab: 10, Pharmacy: 10 } } as never;
const ctx: any = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync('apps-script/Logic.gs', 'utf8'), ctx);   // the server's own validator

const ans = (o: Record<string, [string, string?]>) => Object.fromEntries(Object.entries(o).map(([k, [answer, comment = '']]) => [k, { answer, comment }]));
const req = (department: string, id: string, theme: string, desire: string, kind = 'catalog') => ({ department, id, kind, module: department, theme, text: `Function ${id}`, desire });
export const data: ServerResults = {
  requirements: [req('Lab', '1', 'Functionality', 'Must-have'), req('Lab', 'c1', 'Integration Capabilities', 'Should-have', 'custom'), req('Pharmacy', '3', 'Compliance and Regulatory Adherence', 'Should-have')],
  weights: { Lab: 60, Pharmacy: 40 },
  vendors: [
    { id: 'V01', name: 'Vendor X', respondent: 'Omar', status: 'submitted', answered: 3, total: 3, submittedAt: '2026-10-30T10:00:00Z', answers: ans({ 1: ['Available'], c1: ['Partial', 'roadmap Q3'], 3: ['Almost'] }) },
    { id: 'V02', name: 'Vendor Y', respondent: 'Lina', status: 'submitted', answered: 3, total: 3, submittedAt: '2026-10-30T11:00:00Z', answers: ans({ 1: ['Available'], c1: ['Available'], 3: ['Available'] }) },
    { id: 'V03', name: 'Vendor Z', respondent: 'Sam', status: 'draft', answered: 1, total: 3, submittedAt: '', answers: ans({ 1: ['Available'] }) },
  ],
};
const ev = buildEvaluation(data, cfg, () => '', new Date('2026-10-30T12:00:00Z'));
const sheet = (n: string) => ev.sheets.find(s => s.name === n)!;
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

test('only submitted vendors are ranked; totals are out of 100 and a perfect vendor gets 100', () => {
  assert.deepEqual(ev.ranked.map(r => [r.vendor.name, r.rank]), [['Vendor Y', 1], ['Vendor X', 2]]);
  near(ev.ranked[0].result.total, 100);
  const p = scoring.priorityWeights as Record<string, number>, a = scoring.answerScores as Record<string, number>;
  near(ev.ranked[1].result.total, 60 * ((a.Available * p['Must-have'] + a.Partial * p['Should-have']) / (p['Must-have'] + p['Should-have'])) + 40 * a.Almost);
  assert.deepEqual(ev.pending.map(v => v.name), ['Vendor Z']);
  assert.match(ev.warnings.join(' '), /1 vendor has not submitted/);
});
test('wrong weights are reported, not scored', () => {
  const bad = buildEvaluation({ ...data, weights: { Lab: 60, Pharmacy: 30 } }, cfg);
  assert.equal(bad.ranked.length, 0); assert.match(bad.warnings.join(' '), /must add up to 100/);
});
test('the sheets follow the TFAT layout', () => {
  assert.deepEqual(ev.sheets.map(s => s.name), ['Ranking', 'Evaluation Score', 'Evaluation values', 'Colour guide', 'Lab', 'Pharmacy']);
  const e = sheet('Evaluation Score');
  assert.equal(e.columns.length, 15); assert.deepEqual(e.columns.slice(3, 11).map(c => c.header)[0], 'Automation & Workflow');
  assert.equal(e.rows.length, 2 * 2);                                                       // 2 vendors x 2 modules
  assert.deepEqual(e.columns.slice(11).map(c => c.header), ['Total per Module', 'Max Module Score', 'Module Weight', 'Weighted Score']);
});
test('every sheet passes the server check, formulas included', () => {
  assert.equal(ctx.validateView_(JSON.parse(JSON.stringify(ev.sheets))), null);
  const evil = JSON.parse(JSON.stringify(ev.sheets)); evil[0].rows[0][0] = { f: '=IMPORTXML("http://x","//a")' };
  assert.equal(ctx.validateView_(evil)?.code, 'E-VAL-11');
});
test('formula runs are grouped by column for fast writing', () => {
  const runs = ctx.formulaRuns_(sheet('Lab'), 2);
  assert.ok(runs.length > 0 && runs.every((r: any) => r.formulas.every((f: string[]) => f[0].startsWith('='))));
  assert.equal(runs.reduce((n: number, r: any) => n + r.formulas.length, 0), sheet('Lab').rows.flat().filter((c: any) => typeof c === 'object').length);
});

test('scores use the corrected answers; the ranking says how many answers TopMed corrected', () => {
  // Vendor X answered Partial on c1; TopMed corrected it to Available (the server already merges this into `answers`).
  const fixed: ServerResults = { ...data, vendors: data.vendors.map(v => (v.id !== 'V01' ? v : { ...v, answers: ans({ 1: ['Available'], c1: ['Available', 'roadmap Q3'], 3: ['Almost'] }),
    edits: { c1: { answer: 'Available', comment: 'roadmap Q3', reason: 'Said so in the comment', by: 'sara@topmed.org', at: '2026-10-31T10:00:00Z', original: { answer: 'Partial', comment: 'roadmap Q3' } },
      3: { answer: 'Almost', comment: '', reason: 'x', by: 'y', at: 'z', original: { answer: 'Available', comment: '' }, outdated: true } } })) };
  const e2 = buildEvaluation(fixed, cfg);
  assert.ok(e2.ranked.find(r => r.vendor.id === 'V01')!.result.total > ev.ranked.find(r => r.vendor.id === 'V01')!.result.total);
  const rk = e2.sheets.find(s => s.name === 'Ranking')!;
  assert.equal(rk.columns.at(-1)!.header, 'Corrected by TopMed');
  const row = rk.rows.find(r => r[1] === 'Vendor X')!; assert.equal(row.at(-1), 1);                                                  // the outdated correction is not counted
  assert.ok(rk.rows.every(r => r.length === rk.columns.length));
  assert.match(String(rk.notes![1][1]), /originals stay/);
});

test('the final report holds plain values only (no formulas) and the same ranking, modules and answers the client asked for', () => {
  const rep = buildFinalReport({ hospital: 'Cairo Hospital', date: '2026-11-20', version: 2, preparedBy: 'Sara' }, ev, data);
  assert.deepEqual(rep.map(s => s.name), ['Summary', 'By module', 'Requested functions']);
  assert.ok(rep.every(s => s.rows.every(r => r.every(c => typeof c !== 'object'))), 'no formulas');
  const summary = rep[0];
  assert.deepEqual(summary.rows.map(r => [r[0], r[1]]), [[1, 'Vendor Y'], [2, 'Vendor X']]);
  assert.equal(summary.rows[0][2], 100);
  assert.ok(summary.notes!.some(([k, v]) => k === 'Requirements version' && /updated \(version 2\)/.test(v)));
  assert.deepEqual(rep[1].columns.map(c => c.header), ['Module', 'Weight', 'Vendor Y', 'Vendor X']);
  assert.equal(rep[2].rows.length, data.requirements.length);
  assert.deepEqual(rep[2].rows[0].slice(4), ['Available', 'Available']);                                  // each vendor's answer, ranked order
  assert.match(reportFileName('Cairo / Hospital', new Date('2026-11-20T00:00:00Z')), /^TopMed_Report_Cairo_Hospital_2026-11-20\.xlsx$/);
});
test('vendors that submitted but were not reviewed are listed, so Save can warn', () => {
  const marked: ServerResults = { ...data, vendors: data.vendors.map(v => (v.id === 'V01' ? { ...v, reviewed: { by: 'sara', at: 't' } } : v)) };
  assert.deepEqual(unreviewedVendors(marked).map(v => v.name), ['Vendor Y']);                              // Z has not submitted, so it is not waiting for review
  assert.deepEqual(unreviewedVendors(data).map(v => v.name), ['Vendor X', 'Vendor Y']);
});
