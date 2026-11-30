import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { errors } from '../src/features/help/errors.ts';
import { guides } from '../src/features/help/guides.ts';

const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const CODE = /E-(?:[A-Z]+-\d+|NOTFOUND|UNKNOWN)/g;
const known = new Set(errors.map(e => e.code));

test('every error code the app or the server can show is explained, in both languages', () => {
  const used = new Set<string>();
  for (const f of [...walk('src'), ...walk('apps-script')].filter(f => !f.includes(`${path.sep}help${path.sep}`) && /\.(ts|tsx|gs)$/.test(f)))
    for (const m of fs.readFileSync(f, 'utf8').matchAll(CODE)) used.add(m[0]);
  assert.deepEqual([...used].filter(c => !known.has(c)).sort(), [], 'codes missing from src/features/help/errors.ts');
  assert.deepEqual([...known].filter(c => !used.has(c)).sort(), [], 'documented codes that no longer exist in the code');
});
test('error table is complete and has no duplicates', () => {
  assert.equal(known.size, errors.length);
  for (const e of errors) for (const l of ['en', 'ar'] as const) { assert.ok(e[l].meaning.trim() && e[l].action.trim(), `${e.code} ${l}`); }
  assert.ok(errors.filter(e => e.who !== 'staff').length >= 10, 'vendors need their own codes');
});
test('English and Arabic guides have exactly the same structure', () => {
  for (const a of ['staff', 'vendor'] as const) {
    const en = guides[a].en, ar = guides[a].ar;
    assert.deepEqual(en.sections.map(s => s.id), ar.sections.map(s => s.id), `${a} section ids`);
    en.sections.forEach((s, i) => {
      const t = ar.sections[i];
      assert.deepEqual([s.steps?.length, s.bullets?.length, s.table?.rows.length, s.table?.head.length, s.special, s.tone], [t.steps?.length, t.bullets?.length, t.table?.rows.length, t.table?.head.length, t.special, t.tone], `${a}/${s.id}`);
      t.table?.rows.forEach(r => assert.equal(r.length, t.table!.head.length, `${a}/${s.id} row width`));
    });
  }
});
test('guides only mention codes that exist; both audiences get the safety and error sections', () => {
  for (const a of ['staff', 'vendor'] as const) for (const l of ['en', 'ar'] as const) {
    const text = JSON.stringify(guides[a][l]);
    for (const m of text.matchAll(CODE)) assert.ok(known.has(m[0]), `${m[0]} in ${a}/${l}`);
    const ids = guides[a][l].sections.map(s => s.id);
    for (const need of ['safety', 'errors', 'device', 'trouble']) assert.ok(ids.includes(need), `${a}/${l} needs ${need}`);
  }
});
test('the guides tell people about patient data and about confirming that work arrived', () => {
  assert.match(JSON.stringify(guides.staff.en), /patient/i); assert.match(JSON.stringify(guides.staff.ar), /مرضى/);
  assert.match(JSON.stringify(guides.vendor.en), /receipt/i); assert.match(JSON.stringify(guides.vendor.ar), /إيصال/);
});

test('colour dots: same markers in English and Arabic, only known colours, and the status table uses them', () => {
  const DOTS = /\{[a-z]+\}/g;
  for (const a of ['staff', 'vendor'] as const) {
    const en = guides[a].en, ar = guides[a].ar;
    en.sections.forEach((s, i) => assert.deepEqual(JSON.stringify(s).match(DOTS) ?? [], JSON.stringify(ar.sections[i]).match(DOTS) ?? [], `${a}/${s.id}`));
    for (const m of JSON.stringify(guides[a]).matchAll(DOTS)) assert.ok(['{green}', '{amber}', '{red}', '{gray}'].includes(m[0]), m[0]);
  }
  const status = guides.staff.en.sections.find(s => s.id === 'status')!;
  assert.deepEqual(status.table!.rows.map(r => r[0].match(/^\{(\w+)\}/)?.[1]), ['green', 'amber', 'red', 'red', 'amber']);
  assert.ok(!/\b(green|red|amber|yellow)\b[:]/i.test(JSON.stringify(guides.staff.en.sections.find(s => s.id === 'status'))), 'colour words are replaced by dots');
});
