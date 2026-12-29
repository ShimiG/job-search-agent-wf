import assert from 'node:assert/strict';
import { it } from 'node:test';
import { JobStore } from '../src/db/store.ts';

it('lastFinishedAt gives the last completed run of that agent', () => {
  const store = new JobStore(':memory:');
  assert.equal(store.lastFinishedAt('scout'), null);
  store.finishRun(store.startRun('scout', '2026-12-28T08:00:00.000Z'), {}, '2026-12-28T08:10:00.000Z');
  store.finishRun(store.startRun('archiver', '2026-12-28T09:00:00.000Z'), {}, '2026-12-28T09:01:00.000Z');
  // Still going, or crashed: the shortlist is from the run before.
  store.startRun('scout', '2026-12-29T08:00:00.000Z');
  assert.equal(store.lastFinishedAt('scout'), '2026-12-28T08:10:00.000Z');
  store.close();
});
