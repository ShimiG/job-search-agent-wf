import { UNSENT_STATUSES, type JobStore } from '../db/store.ts';
import type { JobStatus } from '../types.ts';

/*
 * Why you decided not to send an application you had picked. The reason is kept as part of the status
 * reason ("rejected at review: already applied"), so it shows wherever the job's history does.
 */

export const REJECT_REASONS = {
  already_applied: 'Already applied',
  no_longer_available: 'No longer available',
  changed_mind: 'Changed my mind',
} as const;
export type RejectReason = keyof typeof REJECT_REASONS;
export const REJECT_REASON_IDS = Object.keys(REJECT_REASONS) as [RejectReason, ...RejectReason[]];

export const NO_REASON = 'No reason given';

/** The status reason to record: what you did, and why when you said. */
export function withRejectReason(what: string, reason?: RejectReason): string {
  return reason ? `${what}: ${REJECT_REASONS[reason].toLowerCase()}` : what;
}

export interface RejectionReport {
  total: number;
  /** Every reason, in the order the dropdown lists them, then the ones without a reason if there are any. */
  byReason: Array<{ label: string; jobs: number }>;
}

/**
 * Applications you rejected or removed after picking them and before they were sent, by reason. One you
 * brought back since isn't counted, and neither is a posting dismissed straight from the shortlist.
 */
export function rejectionReport(store: JobStore): RejectionReport {
  const last = new Map<number, { from: string | null; to: string; reason: string | null; actor: string }>();
  for (const h of store.allHistory()) last.set(h.jobId, h);
  const rejected = [...last.values()].filter((h) => h.to === 'dismissed' && h.actor === 'user' && UNSENT_STATUSES.includes(h.from as JobStatus));

  const byReason: RejectionReport['byReason'] = Object.values(REJECT_REASONS).map((label) => ({
    label,
    jobs: rejected.filter((h) => h.reason?.endsWith(`: ${label.toLowerCase()}`)).length,
  }));
  const unexplained = rejected.length - byReason.reduce((sum, r) => sum + r.jobs, 0);
  if (unexplained) byReason.push({ label: NO_REASON, jobs: unexplained });
  return { total: rejected.length, byReason };
}

/** Plain text for the CLI, or null when there is nothing to report. */
export function formatRejectionReport(report: RejectionReport): string | null {
  if (!report.total) return null;
  const width = Math.max(...report.byReason.map((r) => r.label.length));
  return [`${report.total} picked application(s) you rejected before sending:`, ...report.byReason.map((r) => `  ${r.label.padEnd(width)}  ${r.jobs}`)].join('\n');
}
