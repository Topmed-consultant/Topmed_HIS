import test from 'node:test';
import assert from 'node:assert/strict';
import { backTarget } from '../src/lib/backTarget.ts';

test('in-app history exists: go back in it', () => assert.equal(backTarget('k3j2h1', '/p/1/setup'), -1));
test('first entry of the session (direct link or refresh): go to the logical parent', () => assert.equal(backTarget('default', '/p/1/setup'), '/p/1/setup'));
