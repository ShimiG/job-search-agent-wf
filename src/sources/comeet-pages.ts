import type { JobStore } from '../db/store.ts';
import { mapWithConcurrency } from '../util/limiter.ts';
import type { Logger } from '../util/logger.ts';
import { referralCode, splitReferral, withReferral } from '../util/referral.ts';
import { titleCase } from '../util/text.ts';
import { comeetJob, ComeetPosition } from './ats.ts';
import { formatError, SourceFormatError, type SourceAdapter } from './common.ts';
import { HttpError, type Http } from './http.ts';
import { z } from 'zod';

/*
 * Companies on Comeet, found by searching the web (llm/comeet-search.ts). A company's public Comeet page
 * carries all its open positions as data, so one link to any of its jobs, even a closed one, is enough to
 * read everything it has open, with no API token. Companies found are remembered and their pages read on
 * every run, which is free; only finding new ones costs a search.
 */

export interface ComeetLink {
  slug: string;
  /** The company's ID. */
  uid: string;
  /** The position's ID, when the link is to one job. */
  position?: string;
}

const UID = /^[0-9a-f]{2}\.[0-9a-f]{3}$/i;

/** Positions listed in several places get a suffix per place ("B3.36D-66.306"). */
const positionId = (uid: string) => uid.split('-')[0]!.toUpperCase();

/** Reads a Comeet careers link: comeet.com/jobs/<company>/<company ID>[/<title>/<position ID>]. */
export function parseComeetLink(link: string): ComeetLink | null {
  const url = URL.parse(link);
  if (!url || !/^(www\.)?comeet\.com?$/i.test(url.hostname)) return null;
  const [jobs, slug, uid, , position] = url.pathname.split('/').filter(Boolean);
  if (jobs !== 'jobs' || !slug || !/^[\w.-]+$/.test(slug) || !uid || !UID.test(uid)) return null;
  const id = position && positionId(position);
  return { slug, uid: uid.toUpperCase(), ...(id && UID.test(id) ? { position: id } : {}) };
}

/** Every Comeet careers link written on a page (a Telegram channel, a blog). */
export function comeetLinksIn(html: string): string[] {
  const found = html.replace(/&amp;/g, '&').match(/https?:\/\/(?:www\.)?comeet\.com?\/jobs\/[^\s"'<>()\\]+/gi) ?? [];
  return [...new Set(found)].filter((l) => parseComeetLink(l));
}

// ---------------------------------------------------------------- companies found so far

const COMPANIES_KEY = 'comeet.companies';
const SEARCHED_KEY = 'comeet.searchedAt';

const Companies = z.record(
  z.string(),
  z.object({
    slug: z.string(),
    foundAt: z.string(),
    /** A referral code shared for the whole company. */
    referral: z.string().optional(),
    /** Referral codes shared for one position, by position ID. */
    positionReferrals: z.record(z.string(), z.string()).default({}),
  }),
);
type Companies = z.infer<typeof Companies>;

function loadCompanies(store: JobStore): Companies {
  const saved = store.getKv(COMPANIES_KEY);
  return saved ? Companies.parse(JSON.parse(saved)) : {};
}

export const knownCompanies = (store: JobStore): number => Object.keys(loadCompanies(store)).length;

/** Adds the companies behind these links, and the referral codes on them. Returns how many are new. */
export function rememberCompanies(store: JobStore, links: string[], maxCompanies: number, now: string): number {
  const companies = loadCompanies(store);
  let added = 0;
  for (const link of links) {
    const at = parseComeetLink(link);
    if (!at) continue;
    let company = companies[at.uid];
    if (!company) {
      if (Object.keys(companies).length >= maxCompanies) continue;
      company = companies[at.uid] = { slug: at.slug, foundAt: now, positionReferrals: {} };
      added++;
    }
    const { referral } = splitReferral(link);
    const code = referral && referralCode(referral);
    if (!code) continue;
    if (at.position) company.positionReferrals[at.position] ??= code;
    else company.referral ??= code;
  }
  store.setKv(COMPANIES_KEY, JSON.stringify(companies));
  return added;
}

/** Offers the referral links found to the jobs they're for. None is used until you choose it on the job. */
export function offerReferrals(store: JobStore): number {
  let offered = 0;
  store.db.transaction(() => {
    for (const [uid, company] of Object.entries(loadCompanies(store))) {
      if (!company.referral && !Object.keys(company.positionReferrals).length) continue;
      for (const job of store.withoutReferral('comeet', `${uid}:`)) {
        // A company's own careers site may not pass the code on: only Comeet's pages are known to.
        if (!parseComeetLink(job.url)) continue;
        const code = company.positionReferrals[positionId(job.externalId.slice(uid.length + 1))] ?? company.referral;
        if (!code) continue;
        store.offerReferral(job.id, withReferral(job.url, code));
        offered++;
      }
    }
  })();
  return offered;
}

// ---------------------------------------------------------------- reading a company's page

/** One of the page's data variables: `NAME = <JSON>;` on a line of its own. */
function pageData(html: string, name: string): unknown {
  const line = new RegExp(`^\\s*${name} = (.+);\\s*$`, 'm').exec(html)?.[1];
  if (!line) return undefined;
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
}

const PagePositions = z.array(
  ComeetPosition.extend({
    custom_fields: z.object({ details: ComeetPosition.shape.details }).nullish(),
    is_internal: z.boolean().nullish(),
  }),
);

export function createComeetPageAdapter(uid: string, slug: string): SourceAdapter {
  const key = `comeet:${slug}`;
  const page = `https://www.comeet.com/jobs/${slug}/${uid}`;
  return {
    key,
    kind: 'comeet',
    // The same IDs as the company's API board, so moving between the two never duplicates a job.
    snapshotPrefix: `${uid}:`,
    async fetchJobs(http: Http) {
      let html: string;
      try {
        html = await http.getText!(page);
      } catch (err) {
        // The company left Comeet: it has nothing open there.
        if (err instanceof HttpError && (err.status === 404 || err.status === 410)) return [];
        throw err;
      }
      const data = pageData(html, 'COMPANY_POSITIONS_DATA');
      if (!Array.isArray(data)) throw new SourceFormatError(`${key}: no list of positions on ${page}`);
      const parsed = PagePositions.safeParse(data);
      if (!parsed.success) throw formatError(key, parsed.error.issues);
      const named = z.object({ name: z.string().min(1) }).safeParse(pageData(html, 'COMPANY_DATA'));
      const company = named.success ? named.data.name : titleCase(slug);
      return parsed.data
        .filter((p) => !p.is_internal && p.url_comeet_hosted_page)
        .map((p) => comeetJob({ ...p, details: p.custom_fields?.details }, uid, company, splitReferral(p.url_comeet_hosted_page!).plain));
    },
  };
}

// ---------------------------------------------------------------- one run

export interface ComeetSearchConfig {
  enabled: boolean;
  roles: string[];
  everyHours: number;
  maxCompanies: number;
}

/** Searches the web and returns the addresses in the results. */
export interface ComeetFinder {
  find(roles: string[], place: string): Promise<string[]>;
}

export interface ComeetDeps {
  config: ComeetSearchConfig;
  /** Omitted (no API key, or a run without Claude): companies already found are still read. */
  finder?: ComeetFinder;
  /** Companies you added as boards: read through their API instead. */
  boardUids: string[];
}

export interface ComeetStats {
  searched: boolean;
  newCompanies: number;
  companies: number;
}

/** Pages whose Comeet links are read, per search. */
const PAGES_PER_SEARCH = 8;
const ROLES_PER_SEARCH = 3;
/** Never opened: their terms forbid automated access. */
const NEVER_OPENED = /(^|\.)(linkedin|facebook|instagram|indeed|glassdoor|ziprecruiter)\.com$/i;

/** A few of your roles each time, moving through the list from one search to the next. */
export function rolesFor(roles: string[], now: Date): string[] {
  if (roles.length <= ROLES_PER_SEARCH) return roles;
  const start = (Math.floor(now.getTime() / 86_400_000) * ROLES_PER_SEARCH) % roles.length;
  return Array.from({ length: ROLES_PER_SEARCH }, (_, i) => roles[(start + i) % roles.length]!);
}

/** Looks for new companies when a search is due, then returns a source for every company known. */
export async function comeetSources(
  deps: ComeetDeps,
  ctx: { store: JobStore; http: Http; logger: Logger; roles: string[]; place: string; now: Date },
): Promise<{ adapters: SourceAdapter[]; stats: ComeetStats }> {
  const { store, http, logger, now } = ctx;
  const { config } = deps;
  const stats: ComeetStats = { searched: false, newCompanies: 0, companies: 0 };
  if (!config.enabled || !http.getText) return { adapters: [], stats };

  const last = store.getKv(SEARCHED_KEY);
  const due = !last || now.getTime() - Date.parse(last) >= config.everyHours * 3_600_000;
  if (deps.finder && due) {
    try {
      const results = await deps.finder.find(rolesFor(config.roles.length ? config.roles : ctx.roles, now), ctx.place);
      const links = results.filter((u) => parseComeetLink(u));
      const pages = results.filter((u) => !parseComeetLink(u) && !NEVER_OPENED.test(URL.parse(u)?.hostname ?? 'linkedin.com')).slice(0, PAGES_PER_SEARCH);
      await mapWithConcurrency(pages, 4, async (page) => {
        try {
          links.push(...comeetLinksIn(await http.getText!(page, { retries: 0 })));
        } catch (err) {
          logger.debug(`Comeet search: could not read ${page}: ${(err as Error).message}`);
        }
      });
      stats.newCompanies = rememberCompanies(store, links, config.maxCompanies, now.toISOString());
      stats.searched = true;
      store.setKv(SEARCHED_KEY, now.toISOString());
      logger.info(`Comeet search: ${stats.newCompanies} new compan${stats.newCompanies === 1 ? 'y' : 'ies'} found`);
    } catch (err) {
      // Companies found earlier are still read, and the search is tried again next run.
      logger.warn(`Comeet search failed: ${(err as Error).message}`);
    }
  }

  const boards = new Set(deps.boardUids.map((u) => u.toUpperCase()));
  const known = Object.entries(loadCompanies(store));
  stats.companies = known.length;
  return { adapters: known.filter(([uid]) => !boards.has(uid)).map(([uid, c]) => createComeetPageAdapter(uid, c.slug)), stats };
}
