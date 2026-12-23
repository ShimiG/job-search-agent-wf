import type { Preferences } from '../config.ts';
import { CLEARED_REASON, type JobStore } from '../db/store.ts';
import type { SourceAdapter } from '../sources/common.ts';
import type { JobRow } from '../types.ts';
import { tooOld } from './filters.ts';

/*
 * Every few Scout runs (shortlist.refreshEveryRuns, 2 by default) the shortlist is cleared and rebuilt
 * from what the sources return right now, so postings that were deleted, or that no alert mentions any
 * more, don't pile up. A listing that's still there keeps its place and its score: clearing it and
 * scoring it again would cost money and give the same answer. Only `shortlisted` jobs are touched, so
 * anything you picked, applied to or dismissed is never cleared.
 */

const RUNS_KEY = 'scout.runsSinceShortlistRefresh';

export interface RefreshStats {
  /** Taken off because no source returned them this run. */
  cleared: number;
  /** Taken off because they've passed maxAgeDays since they were shortlisted. */
  tooOld: number;
}

const covers = (adapter: SourceAdapter, job: JobRow) =>
  adapter.kind === job.source && (!adapter.snapshotPrefix || job.externalId.startsWith(adapter.snapshotPrefix));

/**
 * Counts this run and, when it's the one that refreshes, clears what's stale. `read` is the sources read
 * in full this run: a job from one that failed or was skipped stays, because nothing says it's gone.
 * With no source read at all, the refresh waits for the next run. Returns null when nothing was refreshed.
 */
export function refreshShortlist(store: JobStore, read: SourceAdapter[], prefs: Preferences, runStartedAt: string, now: Date): RefreshStats | null {
  const every = prefs.shortlist.refreshEveryRuns;
  if (every === 0) return null;
  return store.db.transaction(() => {
    const runs = Number(store.getKv(RUNS_KEY) ?? 0) + 1;
    if (runs < every || read.length === 0) {
      store.setKv(RUNS_KEY, String(runs));
      return null;
    }
    store.setKv(RUNS_KEY, '0');

    const stats: RefreshStats = { cleared: 0, tooOld: 0 };
    const listed = store.listedSince(runStartedAt);
    for (const job of store.listByStatus(['shortlisted'])) {
      // You added it yourself: no source would ever return it.
      if (job.source === 'manual') continue;
      const old = tooOld(job, prefs, now);
      if (old) {
        store.setStatus(job.id, 'filtered_out', old, 'scout', now.toISOString());
        stats.tooOld++;
      } else if (!listed.has(job.id) && read.some((a) => covers(a, job))) {
        store.setStatus(job.id, 'filtered_out', CLEARED_REASON, 'scout', now.toISOString());
        stats.cleared++;
      }
    }
    return stats;
  })();
}

/**
 * A cleared job that a source lists again (a new alert for it, say) goes back through the filters and
 * dedupe. Its score is kept, so it returns to the shortlist without being paid for twice.
 */
export function relistCleared(store: JobStore, runStartedAt: string, now: string): number {
  const listed = store.listedSince(runStartedAt);
  const back = store.listByStatus(['filtered_out']).filter((j) => j.statusReason === CLEARED_REASON && listed.has(j.id));
  store.db.transaction(() => {
    for (const job of back) store.setStatus(job.id, 'discovered', 'listed again', 'scout', now);
  })();
  return back.length;
}
