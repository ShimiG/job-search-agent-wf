import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { JobStore } from '../src/db/store.ts';
import { applyPicks, applyReview, removeJob } from '../src/decisions.ts';
import { formatRejectionReport, rejectionReport } from '../src/pipeline/rejections.ts';
import type { JobStatus } from '../src/types.ts';
import { makeJob, NOW } from './helpers.ts';

describe('why you rejected an application', () => {
  let store: JobStore;
  let n = 0;
  const seed = (status: JobStatus) => {
    n++;
    const { id } = store.upsert(makeJob({ externalId: `co:${n}`, company: `Company ${n}`, url: `https://example.com/jobs/${n}` }), NOW.toISOString());
    store.setStatus(id, status, null, 'user', NOW.toISOString());
    return id;
  };
  const counts = () => Object.fromEntries(rejectionReport(store).byReason.map((r) => [r.label, r.jobs]));

  beforeEach(() => {
    store = new JobStore(':memory:');
  });

  it('keeps the reason with the job and counts it, whether rejected or removed', () => {
    const rejected = seed('tailored');
    applyReview(store, { reject: [rejected], reason: 'already_applied' });
    assert.equal(store.get(rejected)!.statusReason, 'rejected at review: already applied');
    const removed = seed('needs_manual');
    removeJob(store, removed, NOW.toISOString(), 'no_longer_available');
    assert.equal(store.get(removed)!.statusReason, 'removed by you: no longer available');

    assert.deepEqual(counts(), { 'Already applied': 1, 'No longer available': 1, 'Changed my mind': 0 });
    assert.match(formatRejectionReport(rejectionReport(store))!, /^2 picked/);
  });

  it('counts ones rejected before reasons existed apart', () => {
    applyReview(store, { reject: [seed('tailored')] });
    assert.deepEqual(counts(), { 'Already applied': 0, 'No longer available': 0, 'Changed my mind': 0, 'No reason given': 1 });
  });

  it('leaves out postings dismissed from the shortlist, and applications you brought back', () => {
    applyPicks(store, { dismiss: [seed('shortlisted')] });
    removeJob(store, seed('low_score'));
    const back = seed('tailored');
    applyReview(store, { reject: [back], reason: 'changed_mind' });
    applyPicks(store, { pick: [back] });
    assert.equal(rejectionReport(store).total, 0);
    assert.equal(formatRejectionReport(rejectionReport(store)), null);
  });

  it('refuses a reason that is not on the list', () => {
    const id = seed('tailored');
    assert.throws(() => applyReview(store, { reject: [id], reason: 'other' as 'changed_mind' }));
    assert.equal(store.get(id)!.status, 'tailored');
  });
});
