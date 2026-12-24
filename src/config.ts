import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { sandboxContext } from './demo/sandbox.ts';

const keywordList = z.array(z.string().min(1)).default([]);

/** A range of scores, [from, to], both 0-100. */
const scoreBand = z.tuple([z.number().min(0).max(100), z.number().min(0).max(100)]).refine(([from, to]) => from <= to, 'the range must be [from, to] with from no higher than to');

export const PreferencesSchema = z.object({
  /** Free-form roles you're after. Only the LLM sees these. */
  targetRoles: z.array(z.string()).min(1),
  /** What you want and want to avoid, in your own words. Only the LLM sees this. */
  notes: z.string().default(''),
  titleKeywords: z
    .object({
      /** A title must contain at least one of these. Empty = no include filter. */
      include: keywordList,
      exclude: keywordList,
    })
    .default({ include: [], exclude: [] }),
  seniority: z
    .object({
      /** Title keywords for roles that are too senior or too junior. */
      exclude: keywordList,
    })
    .default({ exclude: [] }),
  locations: z.object({
    /** Location text must contain one of these (case-insensitive, any language). */
    allow: keywordList,
    allowRemote: z.boolean().default(true),
    /** false = only hybrid or remote in allowed locations. Jobs that don't say are kept. */
    allowOnsite: z.boolean().default(true),
    /** Remote roles whose location contains one of these are dropped (e.g. "US only"). */
    remoteExclude: keywordList,
    /** Keep jobs that don't state a location at all. */
    allowUnknown: z.boolean().default(true),
  }),
  languages: z
    .object({
      /** Detected posting languages to keep. Use ISO codes: en, he, ru, de, fr, nl, es. */
      postingLanguages: z.array(z.string()).default(['en']),
      /** Drop postings that require fluency in one of these languages. */
      blockRequired: keywordList,
    })
    .default({ postingLanguages: ['en'], blockRequired: [] }),
  excludeCompanies: keywordList,
  employmentTypes: z.object({ exclude: keywordList }).default({ exclude: [] }),
  /** Drop postings older than this. 0 disables the check. */
  maxAgeDays: z.number().int().min(0).default(30),
  scoring: z
    .object({
      /** Minimum score (0-100) to be shortlisted. */
      threshold: z.number().min(0).max(100).default(65),
      /**
       * Cutoff for postings Scout only has a summary of (job alert emails). They're scored conservatively,
       * so the full-posting threshold would hide them all. Unset = same as threshold.
       */
      partialThreshold: z.number().min(0).max(100).optional(),
      /** Cost guard: max LLM calls per run. The rest wait for the next run. */
      maxJobsPerRun: z.number().int().min(1).default(40),
      concurrency: z.number().int().min(1).max(10).default(3),
      maxAttempts: z.number().int().min(1).default(3),
      /**
       * Batch scoring (run --batch) costs half as much, and its scores arrive later, usually within
       * the hour. A run waits this long for them; after that the next run collects them. 0 = don't wait.
       */
      batchWaitMinutes: z.number().int().min(0).max(1440).default(60),
      /**
       * The scorer asks the advisor (a stronger model) when its own score falls in this range, [from, to].
       * Outside it the call is clear enough without a second opinion.
       */
      advisorBand: scoreBand.default([50, 80]),
      /** The same for batch runs. A consultation costs half there, so the range can be wider for about the same spend. */
      batchAdvisorBand: scoreBand.default([40, 90]),
    })
    .default({ threshold: 65, maxJobsPerRun: 40, concurrency: 3, maxAttempts: 3, batchWaitMinutes: 60, advisorBand: [50, 80], batchAdvisorBand: [40, 90] }),
  shortlist: z
    .object({
      /** Every this many Scout runs, clear the shortlist and keep only what the sources still list. 0 = never. */
      refreshEveryRuns: z.number().int().min(0).default(2),
    })
    .default({ refreshEveryRuns: 2 }),
  /**
   * For shortlisted alert-email jobs (title, company and location only): search the web for the full
   * posting on the company's own site, read it in Chrome, then score it again. About 1-3 cents per lookup.
   */
  enrich: z
    .object({
      enabled: z.boolean().default(true),
      maxPerRun: z.number().int().min(0).default(5),
    })
    .default({ enabled: true, maxPerRun: 5 }),
});
export type Preferences = z.infer<typeof PreferencesSchema>;

const boardBase = { company: z.string().min(1), enabled: z.boolean().default(true) };

export const BoardSchema = z.discriminatedUnion('ats', [
  z.object({ ats: z.literal('greenhouse'), token: z.string().min(1), ...boardBase }),
  z.object({
    ats: z.literal('lever'),
    token: z.string().min(1),
    region: z.enum(['global', 'eu']).default('global'),
    ...boardBase,
  }),
  z.object({ ats: z.literal('ashby'), token: z.string().min(1), ...boardBase }),
  z.object({ ats: z.literal('workable'), token: z.string().min(1), ...boardBase }),
  z.object({
    ats: z.literal('comeet'),
    /** The company UID from the Comeet careers URL. */
    uid: z.string().min(1),
    /** The careers API token (found in the careers page source). */
    token: z.string().min(1),
    ...boardBase,
  }),
  z.object({
    ats: z.literal('workday'),
    /** The careers site host, e.g. "nvidia.wd5.myworkdayjobs.com". */
    host: z.string().regex(/^[a-z0-9-]+\.wd\d+\.myworkdayjobs\.com$/i, 'expected <tenant>.wd<N>.myworkdayjobs.com'),
    /** The tenant: the host's first label, e.g. "nvidia". */
    tenant: z.string().min(1),
    /** The careers site name from the URL path, e.g. "NVIDIAExternalCareerSite". */
    site: z.string().min(1),
    /** Search terms (Workday's own search box). Big employers list thousands of jobs: search instead. */
    search: z.array(z.string().min(1)).default([]),
    /** Cap on postings read per run; each one costs a request. */
    maxJobs: z.number().int().min(1).max(2000).default(200),
    ...boardBase,
  }),
  z.object({
    ats: z.literal('remotive'),
    /** Shown in lists. Each job carries its own employer. */
    company: z.string().default('Remotive'),
    /** One category slug, e.g. "software-dev" (remotive.com/api/remote-jobs/categories). Empty = all. */
    category: z.string().default(''),
    /** Words to search titles and descriptions for. Empty = everything. */
    search: z.string().default(''),
    enabled: z.boolean().default(true),
  }),
  z.object({
    ats: z.literal('jobicy'),
    company: z.string().default('Jobicy'),
    /** Region slugs, e.g. ["anywhere", "emea"] (jobicy.com/api/jobs?get=locations). Empty = every region. */
    geo: z.array(z.string().min(1)).default([]),
    /** One category slug, e.g. "engineering". Empty = all. */
    industry: z.string().default(''),
    /** One keyword, 3-50 characters. Empty = none. */
    tag: z.string().default(''),
    /** Cap on postings read per run (the feed covers the last 7 days). */
    maxJobs: z.number().int().min(1).max(5000).default(600),
    enabled: z.boolean().default(true),
  }),
  z.object({
    ats: z.literal('smartrecruiters'),
    /** The company identifier from careers.smartrecruiters.com/<Identifier>. */
    token: z.string().min(1),
    search: z.array(z.string().min(1)).default([]),
    maxJobs: z.number().int().min(1).max(2000).default(200),
    ...boardBase,
  }),
]);
export type BoardConfig = z.infer<typeof BoardSchema>;

export const EmailFeedSchema = z.object({
  name: z.string().regex(/^[a-z0-9_-]+$/i, 'feed names are used in IDs: letters, digits, _ and - only'),
  /** Sender address to search for. */
  from: z.string().min(1),
  /** Regex for job links. Capture group 1 must be the job ID. */
  linkPattern: z.string().min(1),
  /**
   * Canonical job URL. {id} is replaced with the captured ID. Or "{link}": the link as it is in the
   * email, for boards whose links don't show the job's own address (click-tracking links).
   */
  urlTemplate: z.string().refine((t) => t.includes('{id}') || t.includes('{link}'), 'must contain {id} or {link}'),
});
export type EmailFeed = z.infer<typeof EmailFeedSchema>;

export const SourcesSchema = z.object({
  boards: z.array(BoardSchema).default([]),
  emailAlerts: z
    .object({
      enabled: z.boolean().default(false),
      mailbox: z.string().default('INBOX'),
      /** How many days of alert emails to read on each run. */
      sinceDays: z.number().int().min(1).default(3),
      /** Read application confirmation emails and mark those jobs as applied. */
      trackApplications: z.boolean().default(true),
      /** How far back to look for confirmation emails. */
      applicationsSinceDays: z.number().int().min(1).default(365),
      feeds: z.array(EmailFeedSchema).default([]),
      /** Re-open each LinkedIn alert job's public page on every run, and drop jobs that stopped taking applications. */
      checkClosed: z.boolean().default(true),
    })
    .default({ enabled: false, mailbox: 'INBOX', sinceDays: 3, trackApplications: true, applicationsSinceDays: 365, feeds: [], checkClosed: true }),
  /**
   * Searches the web for companies hiring through Comeet, then reads their open jobs on every run.
   * Needs ANTHROPIC_API_KEY. At most 5 searches each time, about 5 cents.
   */
  comeetSearch: z
    .object({
      enabled: z.boolean().default(true),
      /** What to search for, e.g. ["automation engineer"]. Empty = targetRoles in preferences.json. */
      roles: z.array(z.string().min(1)).default([]),
      /** Hours between searches. Runs in between read the companies already found, at no cost. */
      everyHours: z.number().min(1).default(20),
      /** Stop adding companies at this many: each is one page read per run. */
      maxCompanies: z.number().int().min(1).default(100),
    })
    .default({ enabled: true, roles: [], everyHours: 20, maxCompanies: 100 }),
});
export type SourcesConfig = z.infer<typeof SourcesSchema>;

const highlight = z.object({ id: z.string(), text: z.string(), tags: z.array(z.string()).optional() });

/**
 * Structured master CV. Highlight IDs matter: the Tailor agent will cite them
 * to prove every claim in a tailored CV comes from here.
 */
export const MasterCvSchema = z.object({
  name: z.string(),
  headline: z.string(),
  location: z.string().optional(),
  summary: z.string(),
  skills: z.array(z.object({ category: z.string(), items: z.array(z.string()) })),
  experience: z.array(
    z.object({
      id: z.string(),
      company: z.string(),
      role: z.string(),
      start: z.string(),
      end: z.string().optional(),
      highlights: z.array(highlight),
    }),
  ),
  projects: z
    .array(
      z.object({
        id: z.string(),
        name: z.string(),
        stack: z.array(z.string()).default([]),
        highlights: z.array(highlight),
      }),
    )
    .default([]),
  education: z
    .array(z.object({ institution: z.string(), degree: z.string(), year: z.string().optional() }))
    .default([]),
  languages: z.array(z.object({ language: z.string(), level: z.string() })).default([]),
  links: z.record(z.string(), z.string()).default({}),
  /**
   * Certificates you hold. Not kept in master-cv.json: the Tailor adds the ones you uploaded on the
   * review page (see cv/certificates.ts), so they're checked and cited like the rest of your CV.
   */
  certifications: z
    .array(z.object({ id: z.string(), name: z.string(), issuer: z.string().optional(), year: z.string().optional() }))
    .optional(),
});
export type MasterCv = z.infer<typeof MasterCvSchema>;

export interface Paths {
  configDir: string;
  dataDir: string;
  preferences: string;
  sources: string;
  masterCv: string;
  tailor: string;
  submit: string;
  applicationsDir: string;
  browserProfile: string;
  /** Certificate files you uploaded, and their index. */
  certificatesDir: string;
  /** Each agent's log lines, one JSON file per day. */
  logsDir: string;
  /** The latest result of each eval suite you ran. */
  evalsDir: string;
  db: string;
}

export function resolvePaths(root = process.cwd()): Paths {
  // A demo visitor's own copy of the data, when the hosted demo is serving one (src/demo/sandbox.ts).
  const sandbox = sandboxContext.getStore();
  const configDir = sandbox?.configDir ?? path.resolve(root, process.env.SCOUT_CONFIG_DIR ?? 'config');
  const dataDir = sandbox?.dataDir ?? path.resolve(root, process.env.SCOUT_DATA_DIR ?? 'data');
  return {
    configDir,
    dataDir,
    preferences: path.join(configDir, 'preferences.json'),
    sources: path.join(configDir, 'sources.json'),
    masterCv: path.join(dataDir, 'master-cv.json'),
    tailor: path.join(configDir, 'tailor.json'),
    submit: path.join(configDir, 'submit.json'),
    applicationsDir: path.join(dataDir, 'applications'),
    browserProfile: path.join(dataDir, 'browser-profile'),
    certificatesDir: path.join(dataDir, 'certificates'),
    logsDir: path.join(dataDir, 'logs'),
    evalsDir: path.join(dataDir, 'evals'),
    db: !sandbox && process.env.SCOUT_DB_PATH ? path.resolve(root, process.env.SCOUT_DB_PATH) : path.join(dataDir, 'scout.db'),
  };
}

export class ConfigError extends Error {}

export function loadJsonFile<S extends z.ZodType>(file: string, schema: S): z.infer<S> {
  if (!existsSync(file)) {
    throw new ConfigError(`Missing ${file}. Run "npm run scout -- init" to create it from the example.`);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new ConfigError(`${file} is not valid JSON: ${(err as Error).message}`);
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`).join('\n');
    throw new ConfigError(`${file} is invalid:\n${issues}`);
  }
  return parsed.data;
}

export function saveSources(file: string, sources: SourcesConfig): void {
  writeFileSync(file, JSON.stringify(sources, null, 2) + '\n', 'utf8');
}

export interface ImapCredentials {
  host: string;
  port: number;
  user: string;
  password: string;
}

export function imapCredentialsFromEnv(env = process.env): ImapCredentials | null {
  const { IMAP_HOST, IMAP_PORT, IMAP_USER, IMAP_PASSWORD } = env;
  if (!IMAP_USER || !IMAP_PASSWORD) return null;
  return {
    host: IMAP_HOST ?? 'imap.gmail.com',
    port: IMAP_PORT ? Number(IMAP_PORT) : 993,
    user: IMAP_USER,
    password: IMAP_PASSWORD,
  };
}
