import { loadJsonFile, MasterCvSchema, resolvePaths, type MasterCv } from '../config.ts';
import type { JobStore } from '../db/store.ts';
import type { UsageAgent, UsagePurpose } from '../llm/cost.ts';
import { resolveApplyUrl } from '../submit/answers.ts';
import type { PlannedAnswer, SubmitMode } from '../submit/schema.ts';
import type { ClaimVerifier, DraftInput, TailorWriter } from '../tailor/llm.ts';
import { runTailor } from '../tailor/run.ts';
import { TailorConfigSchema, type Draft, type Verdicts } from '../tailor/schema.ts';
import type { Claim } from '../tailor/verify.ts';
import type { JobRow } from '../types.ts';
import { silentLogger } from '../util/logger.ts';
import { buildDraft, DEMO_JOBS, DRAFTS, genericDraft, UNSUPPORTED, type DemoJob, type DemoReply } from './data.ts';

/*
 * Stand-ins for the agents in the hosted demo. They run the project's real pipeline code (the
 * Tailor's normalising, rule checks, keyword coverage and rendering; the store's statuses and
 * history) but replace each Claude call with an answer written in advance, and never open a browser
 * or a mailbox. So the demo behaves like the real thing and costs nothing.
 */

export const DEMO_MODEL = 'claude-sonnet-5-5';
const DAY = 86_400_000;

export const demoKey = (job: Pick<JobRow, 'externalId'>) => job.externalId.replace(/^demo:/, '');
export const demoJob = (key: string) => DEMO_JOBS.find((j) => j.key === key);

/** Records what the real call would have cost, so the Stats tab has something to show. */
export function recordUsage(store: JobStore, u: { at: Date; agent: UsageAgent; purpose: UsagePurpose; jobId: number | null; cost: number; input: number; output: number; model?: string }) {
  store.saveUsage({
    at: u.at.toISOString(), agent: u.agent, purpose: u.purpose, model: u.model ?? DEMO_MODEL, jobId: u.jobId, runId: null,
    inputTokens: u.input, outputTokens: u.output, cacheReadTokens: 0, cacheWriteTokens: 0, webSearches: 0,
    cost: u.cost, durationMs: 4000, error: null,
  });
}

// ---------------------------------------------------------------- Tailor

class ScriptedWriter implements TailorWriter {
  constructor(private readonly cv: MasterCv) {}
  async draft(input: DraftInput): Promise<Draft> {
    const text = (id: string) =>
      [...this.cv.experience, ...this.cv.projects].flatMap((e) => e.highlights).find((h) => h.id === id)?.text ?? '';
    const spec = DRAFTS[demoKey(input.job)] ?? genericDraft(input.job.company, input.job.title);
    return buildDraft(spec, text);
  }
  async reviseLetter(_input: DraftInput, paragraphs: string[]) {
    return paragraphs;
  }
}

/** Approves every claim except the few the demo data marks as overstated. */
class ScriptedVerifier implements ClaimVerifier {
  async verify(_cv: MasterCv, _posting: string, claims: Claim[]): Promise<Verdicts> {
    return {
      claims: claims.map((c) => {
        const bad = UNSUPPORTED.find((u) => c.text.includes(u.phrase));
        return { id: c.id, supported: !bad, problem: bad?.problem ?? '' };
      }),
    };
  }
}

export async function demoTailor(store: JobStore, jobIds: number[], now = new Date()) {
  const paths = resolvePaths();
  const cv = loadJsonFile(paths.masterCv, MasterCvSchema);
  const cfg = loadJsonFile(paths.tailor, TailorConfigSchema);
  const stats = await runTailor(
    { store, cv, cfg, writer: new ScriptedWriter(cv), verifier: new ScriptedVerifier(), pdf: null, outDir: paths.applicationsDir, logger: silentLogger, model: DEMO_MODEL, clock: () => now },
    { jobIds },
  );
  for (const id of jobIds) {
    recordUsage(store, { at: now, agent: 'tailor', purpose: 'draft', jobId: id, cost: 0.061, input: 9_800, output: 2_100 });
    recordUsage(store, { at: now, agent: 'tailor', purpose: 'fact-check', jobId: id, cost: 0.024, input: 6_200, output: 400 });
  }
  return stats;
}

// ---------------------------------------------------------------- Submitter

function formAnswers(job: JobRow): PlannedAnswer[] {
  const a = (label: string, value: string, source: PlannedAnswer['source'], kind: PlannedAnswer['kind'] = 'text'): PlannedAnswer => ({
    key: label.toLowerCase().replace(/\W+/g, '-'), label, kind, required: true, value, source, filled: true,
  });
  return [
    a('First name', 'Dana', 'profile'),
    a('Last name', 'Levi', 'profile'),
    a('Email', 'dana.levi@example.com', 'profile', 'email'),
    a('Resume/CV', 'Dana-Levi-CV.pdf', 'document', 'file'),
    a('Are you legally authorized to work in Israel?', 'Yes', 'answer_bank', 'select'),
    a('How many years of experience do you have with JavaScript?', '5', 'model_fact', 'number'),
    a(
      `Why are you interested in ${job.company}?`,
      `The ${job.title} role is close to what I do now: automation and integrations, including LLM-powered support agents.`,
      'model_draft',
      'textarea',
    ),
  ];
}

/** Every approved job is "sent"; Workday jobs are handed to you, as the real Submitter does. */
export function demoSubmit(store: JobStore, jobIds: number[], mode: SubmitMode, now = new Date()) {
  const done: number[] = [];
  for (const id of jobIds) {
    const job = store.get(id);
    if (!job || !['approved', 'needs_manual'].includes(job.status)) continue;
    const app = store.latestApplication(id);
    const base = { jobId: id, applicationId: app?.id ?? null, mode, applyUrl: resolveApplyUrl(job), screenshots: [], createdAt: now.toISOString() };
    if (job.source === 'workday') {
      store.saveSubmission({ ...base, outcome: 'needs_manual', reason: 'Workday needs an account for each company, so this one is yours to send', fields: null, confirmation: null });
      store.setStatus(id, 'needs_manual', 'Workday: apply yourself', 'submitter', now.toISOString());
      continue;
    }
    if (mode === 'prepare') {
      store.saveSubmission({ ...base, outcome: 'prepared', reason: 'Prepare mode: the form was filled and checked, not submitted', fields: formAnswers(job), confirmation: null });
      store.setStatus(id, 'needs_manual', 'prepared, not submitted (Prepare mode)', 'submitter', now.toISOString());
      continue;
    }
    store.saveSubmission({ ...base, outcome: 'submitted', reason: null, fields: formAnswers(job), confirmation: `Thank you for applying to ${job.company}! (demo: nothing was really sent)` });
    store.setStatus(id, 'submitted', `submitted (${mode})`, 'submitter', now.toISOString());
    recordUsage(store, { at: now, agent: 'submitter', purpose: 'form', jobId: id, cost: 0.012, input: 3_100, output: 250 });
    done.push(id);
  }
  return done;
}

// ---------------------------------------------------------------- Scout

export function addDemoJob(store: JobStore, d: DemoJob, now: Date) {
  const posted = new Date(now.getTime() - d.age * DAY - 3 * 3_600_000);
  const { id } = store.upsert(
    { ...d.job, externalId: `demo:${d.key}`, url: `https://jobs.example.com/${d.key}`, postedAt: posted.toISOString(), descriptionIsPartial: d.job.descriptionIsPartial ?? false },
    posted.toISOString(),
  );
  if (d.referral) store.offerReferral(id, `https://jobs.example.com/${d.key}?coref=1.10.d3M_0A1`);
  if (d.filterReason) {
    store.setStatus(id, 'filtered_out', d.filterReason, 'scout', posted.toISOString());
  } else if (d.score) {
    const at = new Date(posted.getTime() + 3_600_000);
    store.saveScore(id, d.score, d.score.score >= 65 ? 'shortlisted' : 'low_score', at.toISOString(), `claude:${DEMO_MODEL}`);
    recordUsage(store, { at, agent: 'scout', purpose: 'score', jobId: id, cost: 0.018, input: 4_400, output: 380 });
  }
  return id;
}

/** "Run Scout": finds the demo's reserve jobs, once. */
export function demoScout(store: JobStore, now = new Date()) {
  const run = store.startRun('scout', now.toISOString());
  const fresh = DEMO_JOBS.filter((d) => d.stage === 'reserve' && !store.findByExternalId(d.job.source, `demo:${d.key}`));
  for (const d of fresh) addDemoJob(store, { ...d, age: 0 }, new Date(now.getTime() + 3 * 3_600_000 + 60_000));
  store.finishRun(run, { fetched: fresh.length, new: fresh.length }, now.toISOString());
  return fresh.length;
}

// ---------------------------------------------------------------- Archiver

export function saveReply(store: JobStore, job: JobRow, r: DemoReply, at: Date) {
  store.saveResponse(
    {
      messageId: `<demo-${job.id}-${r.kind}-${at.getTime()}@example.com>`, jobId: job.id, receivedAt: at.toISOString(),
      fromName: `${job.company} Recruiting`, fromAddress: 'careers@example.com', subject: r.subject, kind: r.kind,
      company: job.company, title: job.title, summary: r.summary, action: r.action, model: 'ollama:gemma3:12b',
    },
    at.toISOString(),
  );
}

/** "Check email now": files a reply to the newest application that hasn't heard back. */
export function demoArchive(store: JobStore, now = new Date()) {
  const run = store.startRun('archiver', now.toISOString());
  const heard = new Set(store.responses().filter((r) => r.kind !== 'confirmation').map((r) => r.jobId));
  const next = store.sentApplications().find((a) => !heard.has(a.job.id));
  if (next) {
    saveReply(store, next.job, {
      daysAfter: 0, kind: 'interview', subject: `Interview invitation: ${next.job.title}`,
      summary: `${next.job.company} invites Dana to a 30-minute call with the hiring manager.`, action: 'Reply with times that work',
    }, now);
  }
  store.finishRun(run, { read: next ? 1 : 0 }, now.toISOString());
  return next ? next.job.id : null;
}
