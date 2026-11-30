import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initialLang } from '../src/features/help/lang.ts';

test('Help opens in English for staff and vendors, whatever the audience; only an explicit Arabic choice is remembered', () => {
  assert.equal(initialLang('staff', () => null), 'en'); assert.equal(initialLang('vendor', () => null), 'en');
  assert.equal(initialLang('staff', () => 'ar'), 'ar'); assert.equal(initialLang('staff', () => 'en'), 'en');
  assert.equal(initialLang('staff', () => 'fr'), 'en'); assert.equal(initialLang('staff'), 'en');                                    // nothing stored (or no browser storage at all)
});
test('the help page has a close button', () => {
  const src = fs.readFileSync('src/features/help/HelpPage.tsx', 'utf8');
  assert.match(src, /faXmark/); assert.match(src, /aria-label=\{ui\.close\}/);
});
