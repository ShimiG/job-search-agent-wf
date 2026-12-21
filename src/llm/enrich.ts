import { FALLBACK_MODEL, timed, tokenCost, type CostMeter } from './cost.ts';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { looksClosed } from '../pipeline/closed.ts';
import { extractPosting, renderPage, textMentionsTitle } from './posting.ts';
import { normalizeCompany } from '../util/text.ts';
import type { JobRow, WorkplaceType } from '../types.ts';

/*
 * Job alert emails carry only a title, company and location. For the ones that make your shortlist,
 * Claude searches the web for the same job, and the pages it finds are read here in headless Chrome:
 * the company's own careers page or ATS first, then sites copying the posting, following a copy's link
 * to the company's page when it has one. Claude then copies the posting off the page it was read from.
 *
 * Reading pages locally instead of with Claude's web fetch is what keeps a lookup cheap and useful:
 * fetched pages were most of a lookup's tokens, and web fetch can't run the scripts that build
 * Comeet, Ashby and many careers pages, so it came back empty on exactly the pages you apply on.
 *
 * LinkedIn, Indeed and other sites whose terms forbid automated access are blocked from search and
 * are never opened.
 */

export interface FullPosting {
  /** Where the description came from: the company's page or a site copying it. */
  url: string;
  description: string;
  location?: string;
  workplaceType?: WorkplaceType;
  /** ISO date, when the page states when it was posted. */
  postedAt?: string;
}

export interface EnrichUsage {
  /** Input billed at full price, read from cache (0.1×) and written to cache (1.25×). */
  inputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  outputTokens: number;
  searches: number;
  fetches: number;
  /** The model that ran the lookup, for pricing. */
  model?: string;
  /** Dollars already priced elsewhere: copying the posting off the page it was read from. */
  extraCost?: number;
}

export interface Enricher {
  find(job: Pick<JobRow, 'title' | 'company' | 'location' | 'url'>): Promise<LookupResult>;
}

export interface LookupResult {
  posting: FullPosting | null;
  /** The company's own page for applying (its ATS or careers site), when one was seen. */
  applyUrl?: string;
  closed?: boolean;
  reason: string;
  usage: EnrichUsage;
}

/** Applicant tracking systems: their job pages carry the application form. */
const ATS_HOSTS = [
  'greenhouse.io', 'lever.co', 'ashbyhq.com', 'workable.com', 'comeet.com', 'comeet.co', 'smartrecruiters.com',
  'bamboohr.com', 'teamtailor.com', 'recruitee.com', 'breezy.hr', 'jobvite.com', 'personio.de', 'personio.com',
  'pinpointhq.com', 'jazzhr.com', 'applytojob.com', 'rippling-ats.com', 'myworkdayjobs.com', 'hibob.com',
];

export const BLOCKED_DOMAINS = ['linkedin.com', 'indeed.com', 'glassdoor.com', 'ziprecruiter.com'];

const INSTRUCTIONS = `You find where one job is posted on the web. The candidate saw it in a job alert that only gave the title, company and location, and needs the company's own page for it: that's where they apply.

Search for this job on the company's own careers site or its applicant tracking system (Greenhouse, Lever, Ashby, Workable, Comeet, SmartRecruiters, BambooHR, Teamtailor, Workday and similar). Good searches: the company and title with "careers" or "jobs", or with an ATS name. If the company's own page doesn't turn up, sites that copy postings are a fallback.

Then call report_pages once with the pages from your search results that are this exact job: the same company, the same or a near-identical title, and a compatible location. A different role at the same company does not count, and neither does a page listing many jobs. Best first: the company's own job page or its ATS job page, then copies. At most 4. They are opened and checked after you report them, so list only addresses that appeared in your search results, exactly as they appeared.

If nothing in the results is this job, report an empty list. A wrong page is worse than none.`;

const REPORT_TOOL = {
  name: 'report_pages',
  description: 'Report the pages for this job that your searches found, best first, or an empty list. Call exactly once, at the end.',
  strict: true,
  input_schema: {
    type: 'object' as const,
    additionalProperties: false,
    required: ['urls', 'note'],
    properties: {
      urls: {
        type: 'array',
        items: { type: 'string' },
        description: "Addresses from your search results that are this exact job, best first: the company's own or ATS job page before copies. Empty when none.",
      },
      note: { type: 'string', description: 'One short sentence: where you found it, or why not.' },
    },
  },
};

const ReportSchema = z.object({ urls: z.array(z.string()), note: z.string() });

const normUrl = (u: string) => u.trim().replace(/#.*$/, '').replace(/\/+$/, '').toLowerCase();
const words = (text: string) => text.toLowerCase().match(/\p{L}{4,}/gu) ?? [];

/** Share of the description's words that appear on the page it was copied from. Copied text scores near 1. */
export function overlap(description: string, page: string): number {
  const onPage = new Set(words(page));
  const used = words(description);
  if (used.length === 0) return 0;
  return used.filter((w) => onPage.has(w)).length / used.length;
}

const hostOf = (u: string) => {
  try {
    return new URL(u).hostname.toLowerCase();
  } catch {
    return '';
  }
};
const onHost = (host: string, domains: string[]) => domains.some((d) => host === d || host.endsWith(`.${d}`));

/** On an ATS or the company's own site: a page you can apply on. A site copying postings has no form. */
export function isCompanyPage(url: string, company: string): boolean {
  const host = hostOf(url);
  if (!host || onHost(host, BLOCKED_DOMAINS)) return false;
  const companyWords = normalizeCompany(company).split(' ').filter((w) => w.length >= 3);
  const companySite = companyWords.some((w) => host.replace(/[^a-z0-9]/g, '').includes(w.replace(/[^a-z0-9]/g, '')));
  return onHost(host, ATS_HOSTS) || companySite;
}

/** An apply page is accepted only if it was really seen (in search results or opened), on an ATS or the company's site. */
export function checkApplyUrl(url: string, company: string, seen: Set<string>): string | undefined {
  if (![...seen].some((u) => normUrl(u) === normUrl(url))) return undefined;
  return isCompanyPage(url, company) ? url : undefined;
}

/**
 * The pages to open, from what Claude reported: only addresses that really were in its search results
 * (a made-up URL is dropped), never a blocked site, the company's own pages first, at most `max`.
 */
export function pagesToOpen(reported: string[], company: string, seen: Set<string>, max = 3): string[] {
  const real = new Map([...seen].map((u) => [normUrl(u), u]));
  const urls = [...new Set(reported.map((u) => real.get(normUrl(u))).filter((u): u is string => Boolean(u)))];
  const allowed = urls.filter((u) => {
    const host = hostOf(u);
    return host && !onHost(host, BLOCKED_DOMAINS);
  });
  return [...allowed.filter((u) => isCompanyPage(u, company)), ...allowed.filter((u) => !isCompanyPage(u, company))].slice(0, max);
}

/**
 * On a page copying the posting, its link to the company's own page for this job, if it has one: an
 * ATS link first, then one on the company's site that looks like a job page rather than its home page.
 */
export function linkToCompanyPage(links: string[], company: string): string | undefined {
  const usable = links.filter((l) => isCompanyPage(l, company) && /^https?:/.test(l));
  const deep = (l: string) => {
    try {
      return new URL(l).pathname.replace(/\/+$/, '').length > 1;
    } catch {
      return false;
    }
  };
  const ats = usable.find((l) => onHost(hostOf(l), ATS_HOSTS) && deep(l));
  return ats ?? usable.find((l) => deep(l) && /job|career|position|vacanc|opening|apply|role|משרה|משרות|דרושים/i.test(decodeURIComponent(l)));
}

/** Dollars for one lookup, at the rates of the model that ran it (Sonnet 5.5 when not recorded). */
export function enrichCost(u: EnrichUsage): number {
  return tokenCost(u.model ?? FALLBACK_MODEL, { ...u, webSearches: u.searches }) + (u.extraCost ?? 0);
}


/** Opens a page and returns its visible text and links: headless Chrome, or a stand-in in tests. */
export type PageReader = (url: string) => Promise<{ text: string; finalUrl: string; links: string[] }>;

interface ReadPage {
  url: string;
  text: string;
}

const isHaiku = (model: string) => model.startsWith('claude-haiku');

export class AnthropicEnricher implements Enricher {
  private readonly client: Pick<Anthropic, 'beta' | 'messages'>;
  readonly model: string;
  private readonly meter?: CostMeter;
  private readonly read: PageReader;

  constructor(opts: { model?: string; apiKey?: string; client?: Pick<Anthropic, 'beta' | 'messages'>; meter?: CostMeter; browserPath?: string; readPage?: PageReader } = {}) {
    this.client = opts.client ?? new Anthropic({ apiKey: opts.apiKey, maxRetries: 3, timeout: 180_000 });
    // Searching and copying text off a page don't need a large model; every page is checked in code.
    this.model = opts.model || 'claude-haiku-5-5';
    this.meter = opts.meter;
    this.read = opts.readPage ?? ((url) => renderPage(url, opts.browserPath));
  }

  async find(job: Pick<JobRow, 'title' | 'company' | 'location' | 'url'>): Promise<LookupResult> {
    const usage: EnrichUsage = { inputTokens: 0, cacheReadTokens: 0, cacheWriteTokens: 0, outputTokens: 0, searches: 0, fetches: 0, model: this.model, extraCost: 0 };
    const jobId = (job as { id?: unknown }).id;
    const searched = await this.search(job, usage, typeof jobId === 'number' ? jobId : null);
    if ('reason' in searched) return { posting: null, reason: searched.reason, usage };
    const { reported, seen, note } = searched;

    const toOpen = pagesToOpen(reported, job.company, seen);
    if (!toOpen.length) return { posting: null, reason: note || 'no page for this job in the search results', usage };

    // Read the pages: the company's own first. A copy's link to the company's page is followed once.
    let companyPage: ReadPage | undefined;
    let copyPage: ReadPage | undefined;
    const problems: string[] = [];
    const opened = new Set<string>();
    const open = async (url: string): Promise<{ page?: ReadPage; links: string[]; closed?: boolean }> => {
      if (opened.has(normUrl(url))) return { links: [] };
      opened.add(normUrl(url));
      try {
        const { text, finalUrl, links } = await this.read(url);
        const host = hostOf(finalUrl);
        if (!host || onHost(host, BLOCKED_DOMAINS)) return { links: [] };
        if (!textMentionsTitle(text, job.title)) {
          problems.push(`${host} doesn't mention the title`);
          return { links };
        }
        if (looksClosed(text.slice(0, 20_000))) return { closed: true, page: { url: finalUrl, text }, links };
        return { page: { url: finalUrl, text }, links };
      } catch (err) {
        problems.push(`${hostOf(url)}: ${(err as Error).message.split('\n')[0]}`);
        return { links: [] };
      }
    };
    for (const url of toOpen) {
      if (companyPage) break;
      const res = await open(url);
      if (res.closed && res.page) return { posting: null, closed: true, reason: `no longer accepting applications (${res.page.url})`, usage };
      if (res.page && isCompanyPage(res.page.url, job.company)) {
        companyPage = res.page;
        break;
      }
      if (res.page && !copyPage) copyPage = res.page;
      const link = linkToCompanyPage(res.links, job.company);
      if (link) {
        const followed = await open(link);
        if (followed.closed && followed.page) return { posting: null, closed: true, reason: `no longer accepting applications (${followed.page.url})`, usage };
        if (followed.page && isCompanyPage(followed.page.url, job.company)) companyPage = followed.page;
      }
    }

    // Where to apply: the company's page that was read, otherwise one seen in the results (unread).
    const applyUrl = companyPage?.url ?? toOpen.find((u) => isCompanyPage(u, job.company));
    for (const page of [companyPage, copyPage]) {
      if (!page) continue;
      const result = await extractPosting(page.text, job, { model: this.model, client: this.client, url: page.url, meter: this.meter, purpose: 'lookup' });
      usage.extraCost! += result.cost;
      if (result.ok) {
        return {
          posting: { url: page.url, description: result.posting.description, location: result.posting.location, workplaceType: result.posting.workplaceType, postedAt: result.posting.postedAt },
          applyUrl,
          reason: note,
          usage,
        };
      }
      if ('closed' in result && result.closed) return { posting: null, closed: true, reason: `no longer accepting applications (${page.url})`, usage };
      problems.push(`${hostOf(page.url)}: ${result.reason}`);
    }
    return { posting: null, applyUrl, reason: problems.length ? problems.join('; ') : note || 'the pages found could not be read', usage };
  }

  /** Claude's part: web searches, and which results are this job. Nothing is fetched by Claude. */
  private async search(
    job: Pick<JobRow, 'title' | 'company' | 'location' | 'url'>,
    usage: EnrichUsage,
    jobId: number | null,
  ): Promise<{ reason: string } | { reported: string[]; seen: Set<string>; note: string }> {
    const messages: Anthropic.Beta.BetaMessageParam[] = [
      {
        role: 'user',
        content: `Title: ${job.title}\nCompany: ${job.company}\nLocation: ${job.location || 'not stated'}\nSeen at: ${job.url} (for reference only; that site is blocked)`,
      },
    ];
    const seen = new Set<string>();
    // Searches run server-side; a long turn pauses and is resumed by sending it back.
    for (let turn = 0; turn < 3; turn++) {
      const message = await timed(this.meter, 'lookup', this.model, () => this.client.beta.messages.create({
        model: this.model,
        max_tokens: 4000,
        // Haiku has no server-side fallback model; the others fall back if a request is declined.
        ...(isHaiku(this.model) ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
        output_config: { effort: 'low' },
        // Each search step re-reads everything before it; caching makes those re-reads ~10x cheaper.
        cache_control: { type: 'ephemeral' },
        system: INSTRUCTIONS,
        tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: 3, blocked_domains: BLOCKED_DOMAINS }, REPORT_TOOL],
        messages,
      }), jobId);
      this.meter?.record('lookup', this.model, message.usage, jobId);
      usage.inputTokens += message.usage.input_tokens;
      usage.cacheReadTokens += message.usage.cache_read_input_tokens ?? 0;
      usage.cacheWriteTokens += message.usage.cache_creation_input_tokens ?? 0;
      usage.outputTokens += message.usage.output_tokens;
      usage.searches += message.usage.server_tool_use?.web_search_requests ?? 0;

      for (const block of message.content) {
        if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
          for (const r of block.content) if (r.type === 'web_search_result') seen.add(r.url);
        }
      }
      if (message.stop_reason === 'refusal') return { reason: 'the model declined' };
      const report = message.content.find((b) => b.type === 'tool_use' && b.name === 'report_pages');
      if (report && report.type === 'tool_use') {
        const parsed = ReportSchema.safeParse(report.input);
        if (!parsed.success) return { reason: 'malformed report' };
        return { reported: parsed.data.urls, seen, note: parsed.data.note };
      }
      if (message.stop_reason !== 'pause_turn') return { reason: `stopped without a report (${message.stop_reason})` };
      messages.push({ role: 'assistant', content: message.content });
    }
    return { reason: 'gave up after too many search rounds' };
  }
}
