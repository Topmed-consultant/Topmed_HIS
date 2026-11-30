import test from 'node:test';
import assert from 'node:assert/strict';
import { missingComments, needsComment } from '../src/services/vendorRules.ts';

test('only Partial and Almost need a comment; blanks do not count', () => {
  assert.equal(needsComment('Partial'), true); assert.equal(needsComment('Almost'), true);
  assert.equal(needsComment('Available'), false); assert.equal(needsComment('Not Available'), false); assert.equal(needsComment(null), false);
  assert.deepEqual(missingComments({ a: { answer: 'Partial', comment: ' ' }, b: { answer: 'Almost', comment: 'x' }, c: { answer: 'Available', comment: '' }, d: { answer: null, comment: '' } }), ['a']);
});
