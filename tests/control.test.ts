import test from 'node:test';
import assert from 'node:assert/strict';
import { hospitalLive, hospitalOf, type Control } from '../src/services/control.ts';

const prog = (access: 'open' | 'closed', status: 'draft' | 'submitted') => ({ access, status, respondent: '', answered: 0, total: 3, updatedAt: '', submittedAt: '', receiptId: '' });
const c: Control = {
  hospitals: [{ projectId: 'p1', hospital: 'A', code: 'H-AAAA', live: true, publicationId: 'X', publishedAt: '', publishedBy: '', items: 3, url: '' }, { projectId: 'p2', hospital: 'B', code: 'H-BBBB', live: false, publicationId: '', publishedAt: '', publishedBy: '', items: 3, url: '' }],
  vendors: [{ id: 'V1', name: 'One', code: 'x', active: true, hospitals: { p1: prog('open', 'submitted'), p2: prog('open', 'draft') } },
    { id: 'V2', name: 'Two', code: 'y', active: true, hospitals: { p1: prog('closed', 'draft') } }, { id: 'V3', name: 'Three', code: 'z', active: false, hospitals: { p1: prog('open', 'submitted') } }]
};
test('per hospital: live state, code, and only the vendors given that hospital are counted', () => {
  assert.deepEqual(hospitalLive(c, 'p1'), { published: true, code: 'H-AAAA', vendors: 2, submitted: 1 });
  assert.deepEqual(hospitalLive(c, 'p2'), { published: false, code: 'H-BBBB', vendors: 1, submitted: 0 });
  assert.deepEqual(hospitalLive(c, 'nope'), { published: false, code: '', vendors: 0, submitted: 0 });
  assert.deepEqual(hospitalLive(null, 'p1'), { published: false, code: '', vendors: 0, submitted: 0 });
  assert.equal(hospitalOf(c, 'p2')?.hospital, 'B');
});
