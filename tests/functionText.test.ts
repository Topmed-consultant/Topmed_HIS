import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFunctionText } from '../src/services/functionText.ts';
import fns from '../data-private/functions.json' with { type: 'json' };

test('one line stays one line', () => assert.deepEqual(parseFunctionText('Single line only'), { lead: 'Single line only', items: [] }));
test('a lead-in with Word-style "o" sub-bullets becomes a lead and clean points', () => {
  assert.deepEqual(parseFunctionText('Vendor to provide written downtime procedures:\no 724 computers,  Downtime MAR,\no Consider: clinical, administrative, & RCM workflows.'),
    { lead: 'Vendor to provide written downtime procedures:', items: ['724 computers, Downtime MAR,', 'Consider: clinical, administrative, & RCM workflows.'] });
});
test('lines that are all bullets have no lead; numbers and dashes are stripped too', () => {
  assert.deepEqual(parseFunctionText('● First\n● Second'), { lead: '', items: ['First', 'Second'] });
  assert.deepEqual(parseFunctionText('Steps:\n1. one\n2) two\n- three'), { lead: 'Steps:', items: ['one', 'two', 'three'] });
});
test('across all 1,562 real functions: no marker is left in front of a point, and no text is lost', () => {
  for (const f of fns as { text: string }[]) {
    const { lead, items } = parseFunctionText(f.text);
    for (const t of items) assert.ok(!/^(?:[•●▪■◦·]|(?:[*–—-]|o|\d{1,2}[.)])\s)/i.test(t), `marker left in: ${t}`);
    const words = (s: string) => s.replace(/[•●▪■◦·*–—-]|\bo\b|\d{1,2}[.)]/gi, ' ').split(/\s+/).filter(Boolean).length;
    assert.ok(words([lead, ...items].join(' ')) >= words(f.text) - 2 * (items.length + 1), `text lost in: ${f.text.slice(0, 60)}`);
  }
});
test('a bullet glyph stuck to the word is still a bullet', () => assert.deepEqual(parseFunctionText('Staff Work Restrictions:\n●Staff Sick leave\n●Orders'), { lead: 'Staff Work Restrictions:', items: ['Staff Sick leave', 'Orders'] }));

test('numbered glyph bullets ("1 ●text") and a stray opening quote are cleaned', () => {
  const r = parseFunctionText('"Sepsis Case Management and audit: workflow:\n1 ●SOFA score daily doc\n2 ●SOFA Positive score autogenerates alert\n10 ● Tenth point');
  assert.equal(r.lead, 'Sepsis Case Management and audit: workflow:');
  assert.deepEqual(r.items, ['SOFA score daily doc', 'SOFA Positive score autogenerates alert', 'Tenth point']);
  assert.equal(parseFunctionText('"Quoted fully"').lead, '"Quoted fully"');
});
