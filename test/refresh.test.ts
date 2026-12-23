import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { CLEARED_REASON, JobStore } from '../src/db/store.ts';
import { runScout } from '../src/pipeline/run.ts';
import { caseStudy } from '../src/report/metrics.ts';
import type { SourceAdapter } from '../src/sources/common.ts';
import type { NormalizedJob } from '../src/types.ts';
import { silentLogger } from '../src/util/logger.ts';
import { fakeHttp, makeJob, makePrefs } from './helpers.ts';

const DAY = 86_400_000;

describe('shortlist refresh', () => {
  let store: JobStore;
  let clock: Date;
  let alerts: NormalizedJob[];
  let scored: string[];
  let prefs = makePrefs();

  const alert = (id: string, title: string, extra: Partial<NormalizedJob> = {}) =>
    makeJob({ source: 'email', externalId: `drushim:${id}`, company: `Company ${id}`, title, url: `https://example.com/${id}`, descriptionIsPartial: true, postedAt: clock.toISOString(), ...extra });
  const email: SourceAdapter = { key: 'email:alerts', kind: 'email', fetchJobs: async () => alerts };
  const failing: SourceAdapter = { key: 'email:alerts', kind: 'email', fetchJobs: async () => { throw new Error('IMAP down'); } };

  /** One Scout run, a day after the last. */
  const run = (adapters: SourceAdapter[] = [email]) => {
    clock = new Date(clock.getTime() + DAY);
    return runScout({
      store, adapters, prefs, http: fakeHttp({}), logger: silentLogger, clock: () => clock,
      checkPage: async () => 'unknown', checkLinkedIn: null,
      scorer: {
        score: async (job) => {
          scored.push(job.title);
          return { score: /top/i.test(job.title) ? 95 : 80, verdict: 'good', seniorityFit: 'fit', matchReasons: [], gaps: [], dealbreakers: [], summary: '' };
        },
      },
    });
  };
  const ids = () => store.listShortlist().map((j) => j.externalId.split(':')[1]);
  const status = (id: string) => store.findByExternalId('email', `drushim:${id}`)!;

  beforeEach(() => {
    store = new JobStore(':memory:');
    clock = new Date('2026-10-15T08:00:00Z');
    scored = [];
    prefs = makePrefs();
  });

  it('every second run keeps only what is still listed, without scoring it again', async () => {
    alerts = [alert('1', 'Backend Engineer'), alert('2', 'Automation Engineer')];
    assert.equal((await run()).refresh, null);
    alerts = [alerts[1]!, alert('3', 'Integration Engineer')];
    assert.deepEqual((await run()).refresh, { cleared: 1, tooOld: 0 });
    assert.deepEqual(ids().sort(), ['2', '3']);
    assert.equal(status('1').statusReason, CLEARED_REASON);
    assert.equal(scored.length, 3);

    // Third run: nothing is cleared. Fourth: it is.
    alerts = [];
    assert.equal((await run()).refresh, null);
    assert.equal(ids().length, 2);
    assert.equal((await run()).refresh!.cleared, 2);
    assert.deepEqual(ids(), []);
  });

  it('brings a cleared job back with its score when it is listed again', async () => {
    alerts = [alert('1', 'Backend Engineer')];
    const first = alerts;
    await run();
    alerts = [];
    await run();
    alerts = first;
    assert.equal((await run()).relisted, 1);
    assert.deepEqual(ids(), ['1']);
    assert.equal(status('1').score, 80);
    assert.equal(scored.length, 1);
  });

  it('keeps jobs from a source it could not read, and refreshes on the next run instead', async () => {
    alerts = [alert('1', 'Backend Engineer')];
    await run();
    assert.equal((await run([failing])).refresh, null);
    assert.deepEqual(ids(), ['1']);

    // Another source was read, so the refresh happens, but alert jobs can't be judged.
    alerts = [];
    const board: SourceAdapter = { key: 'greenhouse:acme', kind: 'greenhouse', snapshotPrefix: 'acme:', fetchJobs: async () => [] };
    assert.deepEqual((await run([failing, board])).refresh, { cleared: 0, tooOld: 0 });
    assert.deepEqual(ids(), ['1']);
  });

  it('keeps a job whose other listing is still up', async () => {
    alerts = [alert('1', 'Backend Engineer', { company: 'Acme' }), alert('2', 'Backend Engineer', { company: 'Acme' })];
    await run();
    const [kept] = store.listShortlist();
    alerts = alerts.filter((j) => j.externalId !== kept!.externalId);
    await run();
    assert.deepEqual(store.listShortlist().map((j) => j.id), [kept!.id]);
  });

  it('never clears jobs you added or already acted on', async () => {
    alerts = [alert('1', 'Backend Engineer'), alert('2', 'Automation Engineer')];
    await run();
    store.setStatus(status('1').id, 'selected', null, 'user', clock.toISOString());
    store.setStatus(status('2').id, 'dismissed', null, 'user', clock.toISOString());
    const { id } = store.upsert(makeJob({ source: 'manual', externalId: 'https://example.com/mine', company: 'Mine' }), clock.toISOString());
    store.setStatus(id, 'shortlisted', null, 'user', clock.toISOString());
    alerts = [];
    await run();
    assert.equal(status('1').status, 'selected');
    assert.equal(status('2').status, 'dismissed');
    assert.equal(store.get(id)!.status, 'shortlisted');
  });

  it('takes off a job that passed the age limit, even if it is still listed', async () => {
    alerts = [alert('1', 'Backend Engineer', { postedAt: new Date(clock.getTime() - 28.5 * DAY).toISOString() })];
    await run();
    assert.deepEqual(ids(), ['1']);
    assert.deepEqual((await run()).refresh, { cleared: 0, tooOld: 1 });
    assert.match(status('1').statusReason!, /posted 30 days ago/);
  });

  it('refreshEveryRuns changes how often, and 0 turns it off', async () => {
    prefs = makePrefs({ shortlist: { refreshEveryRuns: 0 } });
    alerts = [alert('1', 'Backend Engineer')];
    await run();
    alerts = [];
    await run();
    await run();
    assert.deepEqual(ids(), ['1']);
    prefs = makePrefs({ shortlist: { refreshEveryRuns: 1 } });
    await run();
    assert.deepEqual(ids(), []);
  });

  it('sorts by day, newest first, then by score', async () => {
    const at = (days: number, hour = 8) => new Date(Date.UTC(2026, 9, 15 - days, hour)).toISOString();
    alerts = [
      alert('1', 'Top Backend Engineer', { postedAt: at(5) }),
      alert('2', 'Automation Engineer', { postedAt: at(0, 9) }),
      alert('3', 'Top Integration Engineer', { postedAt: at(0, 7) }),
    ];
    await run();
    assert.deepEqual(ids(), ['3', '2', '1']);
  });

  it('reevaluate leaves cleared jobs cleared, and the stats still count them as shortlisted', async () => {
    alerts = [alert('1', 'Backend Engineer')];
    await run();
    alerts = [];
    await run();
    const report = caseStudy(store, clock);
    assert.equal(report.funnel.shortlisted, 1);
    assert.equal(report.funnel.filteredOut, 0);
    assert.deepEqual(report.filters, []);
    assert.equal(store.requeueForReevaluation(clock.toISOString()), 0);
    assert.equal(status('1').score, null);
  });
});
