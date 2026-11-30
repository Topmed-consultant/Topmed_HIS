import test from 'node:test';
import assert from 'node:assert/strict';
import { deskProgress, deskSteps, firstOpenStep, isStepKey, type DeskContext } from '../src/services/desk.ts';

const base: DeskContext = { finished: true, approved: false, blockers: [], changes: 0, published: false, submitted: 0, vendors: 3, reviewed: 0, corrected: 0, comparisonSaved: false };
const states = (c: Partial<DeskContext>) => deskSteps({ ...base, ...c }).map(s => `${s.key}:${s.state}`).join(' ');

test('the desk always shows the five stages in the order TopMed works', () => {
  assert.deepEqual(deskSteps(base).map(s => s.key), ['review', 'publish', 'answers', 'results', 'save']);
  assert.ok(isStepKey('save') && !isStepKey('approve') && !isStepKey(null));
});
test('review is blocked until the interview is finished, then ready with the first thing to fix', () => {
  assert.equal(states({ finished: false }), 'review:blocked publish:todo answers:todo results:todo save:todo');
  assert.match(deskSteps({ ...base, finished: false })[0].note, /Finish the interview/);
  const s = deskSteps({ ...base, blockers: ['2 added requirements in Lab have no theme.'] });
  assert.equal(s[0].state, 'ready'); assert.match(s[0].note, /no theme/);
});
test('approved: review is done, publish is ready', () => {
  assert.equal(states({ approved: true }), 'review:done publish:ready answers:todo results:todo save:todo');
});
test('published and waiting, then vendors submit; corrections and reviews are counted', () => {
  assert.match(deskSteps({ ...base, approved: true, published: true })[2].note, /Waiting for vendors/);
  assert.equal(states({ approved: true, published: true, submitted: 2 }), 'review:done publish:done answers:ready results:ready save:ready');
  assert.match(deskSteps({ ...base, approved: true, published: true, submitted: 2, reviewed: 1, corrected: 3 })[2].note, /2 of 3 submitted · 1 to review · 3 corrections/);
  assert.equal(deskSteps({ ...base, approved: true, published: true, submitted: 2, reviewed: 2 })[2].state, 'done');
});
test('stopping publishing does not close the later stages: answers that arrived stay usable', () => {
  assert.equal(states({ approved: true, published: false, submitted: 2 }), 'review:done publish:done answers:ready results:ready save:ready');
  assert.match(deskSteps({ ...base, approved: true, published: false, submitted: 2 })[1].note, /Closed to vendors/);
});
test('reopened after publishing: publish is blocked until it is approved again', () => {
  const s = deskSteps({ ...base, approved: false, published: true, submitted: 1 });
  assert.equal(s[1].state, 'blocked'); assert.match(s[1].note, /Approve again/);
});
test('progress counts finished stages; compare counts once every answer is reviewed; the saved comparison finishes it', () => {
  assert.equal(deskProgress(deskSteps(base)).percent, 0);
  assert.equal(deskProgress(deskSteps({ ...base, approved: true })).percent, 20);
  assert.equal(deskProgress(deskSteps({ ...base, approved: true, published: true, submitted: 1, reviewed: 1 })).percent, 80);
  const all = deskProgress(deskSteps({ ...base, approved: true, published: true, submitted: 1, reviewed: 1, comparisonSaved: true }));
  assert.deepEqual([all.done, all.total, all.percent], [5, 5, 100]);
});
test('the first stage to open is the first ready one', () => {
  assert.equal(firstOpenStep(deskSteps(base)), 'review');
  assert.equal(firstOpenStep(deskSteps({ ...base, approved: true })), 'publish');
  assert.equal(firstOpenStep(deskSteps({ ...base, approved: true, published: true, submitted: 1 })), 'answers');
});
