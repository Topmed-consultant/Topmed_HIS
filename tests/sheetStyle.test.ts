import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { BAND, GROUP, HEADER, LINE, SCORE_RULES, TAGS, GUIDE_ROWS } from '../src/services/sheetStyle.ts';

const ctx: any = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync('apps-script/Logic.gs', 'utf8'), ctx);
const S = JSON.parse(JSON.stringify(ctx.STYLE));

test('the app and the Google Sheet use the same palette', () => {
  assert.deepEqual(S.header, [...HEADER]); assert.equal(S.band, BAND); assert.equal(S.group, GROUP); assert.equal(S.line, LINE);
  assert.deepEqual(S.tags, Object.fromEntries(Object.entries(TAGS).map(([k, v]) => [k, [...v]])));
  assert.deepEqual(S.rules, JSON.parse(JSON.stringify(SCORE_RULES)));
});
test('every colour is soft: no saturated red, and text stays readable on its fill', () => {
  const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (const [name, [bg, text]] of Object.entries(TAGS)) {
    assert.ok(lum(bg) > 0.7, `${name} fill should be light`);
    assert.ok(contrast(bg, text) >= (name === '(no answer)' || name === 'Not required' ? 3 : 4.5), `${name} text needs contrast`);
  }
  assert.ok(contrast(HEADER[0], HEADER[1]) >= 7);
});
test('the colour guide explains every colour used', () => {
  const words = GUIDE_ROWS.map(r => r[0]);
  for (const w of ['Must-have', 'Should-have', 'Could-have', 'Nice-to-have', 'Available', 'Almost', 'Partial', 'Not available']) assert.ok(words.includes(w));
  for (const w of words) assert.ok(TAGS[w], `${w} has no colour`);
});
test('styleGrid_ colours by value, bands the rest and marks the first row of each group', () => {
  const spec = { columns: [{ header: 'V', width: 5 }, { header: 'P', width: 5, kind: 'priority' }], style: { bands: true, groupRows: true }, rows: [['Vendor A', 'Must-have'], ['', 'Nope'], ['Vendor B', 'Nice-to-have'], ['', '']] };
  const g = JSON.parse(JSON.stringify(ctx.styleGrid_(spec)));
  assert.deepEqual(g.bg[0], [S.group, S.tags['Must-have'][0]]); assert.equal(g.fc[0][1], S.tags['Must-have'][1]);
  assert.deepEqual(g.bg[1], [S.band, S.band]);                       // not a known word: plain band, no colour
  assert.equal(g.bg[2][0], S.group);
});
