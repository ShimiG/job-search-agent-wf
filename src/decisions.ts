import { z } from 'zod';
import type { JobStore } from './db/store.ts';
import { sweepAppliedListings } from './pipeline/applied.ts';
import { REJECT_REASON_IDS, withRejectReason, type RejectReason } from './pipeline/rejections.ts';
import { parkManualOnly } from './submit/manual.ts';
import type { VerificationReport } from './tailor/schema.ts';
import type { JobStatus } from './types.ts';

// Your two decisions in the pipeline: which jobs to tailor, and which applications to send.
// Used by the LangGraph pipeline's pauses and by the review page, with the same rules as the CLIs.

export interface Skipped {
  id: number;
  reason: string;
}

const Ids = z.array(z.number().int().positive()).default([]);
// Studio's resume box sends the JSON you type as a string.
const parsed = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => {
    if (typeof v !== 'string') return v;
    try {
      return JSON.parse(v);
    } catch {
      return v;
    }
  }, schema);
export const PickAnswerSchema = parsed(z.object({ pick: Ids, dismiss: Ids }));
export const ReviewAnswerSchema = parsed(
  z.object({
    approve: Ids,
    reject: Ids,
    /** Why, for everything in `reject`; counted in Stats. */
    reason: z.enum(REJECT_REASON_IDS).optional(),
    force: z.boolean().default(false),
    /** Submitter mode for what you approve; overrides the one the pipeline run started with. */
    mode: z.enum(['prepare', 'assist', 'auto']).optional(),
  }),
);

// Same transitions as "npm run scout -- pick/dismiss".
const PICK_FROM: Record<'selected' | 'dismissed', JobStatus[]> = {
  selected: ['shortlisted', 'low_score', 'dismissed', 'queued', 'score_error'],
  dismissed: ['shortlisted', 'low_score', 'selected', 'queued', 'score_error'],
};

function move(store: JobStore, ids: number[], to: JobStatus, allowedFrom: JobStatus[], reason: string | null, skipped: Skipped[]): number[] {
  const now = new Date().toISOString();
  const moved: number[] = [];
  for (const id of ids) {
    const job = store.get(id);
    if (!job) skipped.push({ id, reason: 'not found' });
    else if (!allowedFrom.includes(job.status)) skipped.push({ id, reason: `is "${job.status}", can't move to "${to}"` });
    else {
      store.setStatus(id, to, reason, 'user', now);
      moved.push(id);
    }
  }
  return moved;
}

export function applyPicks(store: JobStore, answer: z.input<typeof PickAnswerSchema>): { picked: number[]; skipped: Skipped[] } {
  const { pick, dismiss } = PickAnswerSchema.parse(answer);
  const skipped: Skipped[] = [];
  const picked = move(store, pick, 'selected', PICK_FROM.selected, null, skipped);
  const dismissed = move(store, dismiss, 'dismissed', PICK_FROM.dismissed, null, skipped);
  // Other listings of what you picked or dismissed (another board, an alert email) leave the shortlist with it.
  if (picked.length || dismissed.length) sweepAppliedListings(store, new Date().toISOString());
  return { picked, skipped };
}

// Same rules as "npm run tailor -- approve/reject": unverified claims need force.
export function applyReview(
  store: JobStore,
  answer: z.input<typeof ReviewAnswerSchema>,
): { approved: number[]; manual: number[]; skipped: Skipped[]; mode?: 'prepare' | 'assist' | 'auto' } {
  const { approve, reject, reason, force, mode } = ReviewAnswerSchema.parse(answer);
  const skipped: Skipped[] = [];
  const now = new Date().toISOString();
  const approved: number[] = [];
  // Approved, but on a site the Submitter never acts on (LinkedIn, Indeed...): these wait for you to apply.
  const manual: number[] = [];
  for (const id of approve) {
    const job = store.get(id);
    if (!job || job.status !== 'tailored') {
      skipped.push({ id, reason: job ? `is "${job.status}"; only tailored jobs can be approved` : 'not found' });
      continue;
    }
    const open = unresolvedCount(store, id);
    if (open && !force) {
      skipped.push({ id, reason: `${open} unverified item(s); check "npm run tailor -- show ${id}", or resume with force: true` });
      continue;
    }
    store.setStatus(id, 'approved', open ? `approved with ${open} unverified item(s)` : null, 'user', now);
    if (parkManualOnly(store, store.get(id)!, now)) manual.push(id);
    else approved.push(id);
  }
  const rejected = move(store, reject, 'dismissed', ['tailored', 'selected', 'tailor_error', 'approved'], withRejectReason('rejected at review', reason), skipped);
  if (rejected.length) sweepAppliedListings(store, now);
  return { approved, manual, skipped, ...(mode ? { mode } : {}) };
}

/**
 * "Remove" on the review page (or "npm run scout -- remove"): the job leaves every list, whatever
 * stage it's at, and nothing applies to it. A sent application stays: that's your record, archive it.
 */
export function removeJob(store: JobStore, id: number, now = new Date().toISOString(), reason?: RejectReason): { id: number; from: JobStatus } {
  const job = store.get(id);
  if (!job) throw new Error(`#${id}: not found`);
  if (job.status === 'submitted') throw new Error(`#${id} was sent: use "Send to archive" in Applied instead`);
  if (job.status !== 'dismissed') store.setStatus(id, 'dismissed', withRejectReason('removed by you', reason), 'user', now);
  return { id, from: job.status };
}

export function unresolvedCount(store: JobStore, jobId: number): number {
  const report = store.latestApplication(jobId)?.verification as VerificationReport | undefined;
  return report?.issues.filter((i) => i.severity === 'unresolved').length ?? 0;
}
