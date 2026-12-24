import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { SourcesSchema } from '../src/config.ts';
import { JobStore } from '../src/db/store.ts';
import { AnthropicComeetFinder } from '../src/llm/comeet-search.ts';
import { checkPostingPage } from '../src/pipeline/closed.ts';
import { runScout, type RunDeps } from '../src/pipeline/run.ts';
import { comeetLinksIn, createComeetPageAdapter, parseComeetLink, rolesFor, type ComeetFinder } from '../src/sources/comeet-pages.ts';
import { HttpError, type Http } from '../src/sources/http.ts';
import { silentLogger } from '../src/util/logger.ts';
import { makePrefs, NOW } from './helpers.ts';

const JOB = 'https://www.comeet.com/jobs/epsilon/A1.B2C/automation-developer/F6.A12';
const SHARED = `${JOB}?coref=1.10.rE7_916&t=1762249566738`;
const COMPANY = 'https://www.comeet.com/jobs/epsilon/A1.B2C';

const position = (uid: string, name: string, extra: object = {}) => ({
  uid, name, department: 'R&D', employment_type: 'Full-time', workplace_type: 'Hybrid', time_updated: '2026-10-14T00:00:00Z',
  url_comeet_hosted_page: `${COMPANY}/${name.toLowerCase().replace(/\W+/g, '-')}/${uid}`,
  url_active_page: `https://epsilon.co.il/careers/${uid}?coref=1.10.rE7_916`,
  location: { name: 'Tel Aviv', city: 'Tel Aviv', country: 'IL', is_remote: false },
  custom_fields: { details: [{ name: 'Requirements', value: '<p>REST APIs; you build</p>', order: 2 }, { name: 'Description', value: '<p>Build automations for our customers and partners in production.</p>', order: 1 }] },
  is_internal: false, ...extra,
});
const companyPage = (positions: unknown, name = 'Epsilon') =>
  `<html><script>\n       var COMPANY_POSITIONS_DATA ;\n       COMPANY_DATA = ${JSON.stringify({ name, token: 'x' })};\n       COMPANY_POSITIONS_DATA = ${JSON.stringify(positions)};\n       POSITION_DATA = null;\n</script></html>`;

/** Pages by address; any other address is a 404. */
function web(pages: Record<string, string>): Http & { opened: string[] } {
  const opened: string[] = [];
  return {
    opened,
    getJson: async () => { throw new Error('no JSON here'); },
    getText: async (url) => {
      opened.push(url);
      if (!(url in pages)) throw new HttpError('HTTP 404', 404, url);
      return pages[url]!;
    },
  };
}

describe('Comeet links', () => {
  it('reads the company and position, and nothing that only looks like one', () => {
    assert.deepEqual(parseComeetLink(SHARED), { slug: 'epsilon', uid: 'A1.B2C', position: 'F6.A12' });
    assert.deepEqual(parseComeetLink(COMPANY), { slug: 'epsilon', uid: 'A1.B2C' });
    assert.equal(parseComeetLink('https://www.comeet.com/jobs/a/A1.B2C/x/B3.36D-66.306')?.position, 'B3.36D', 'one position in several places');
    for (const u of ['https://www.comeet.com/pricing', 'https://www.comeet.com/jobs/epsilon', 'https://evilcomeet.com/jobs/a/A1.B2C', 'nonsense']) assert.equal(parseComeetLink(u), null, u);
  });

  it('finds the links written on a page', () => {
    const html = `<a href="${SHARED.replace('&', '&amp;')}">x</a> text ${COMPANY}<br><a href="https://www.comeet.com/about">y</a>`;
    assert.deepEqual(comeetLinksIn(html), [SHARED, COMPANY]);
  });

  it('knows a closed position: Comeet sends it to the company page', async () => {
    const at = (url: string) => (async () => ({ status: 200, ok: true, url, text: async () => 'Careers' })) as unknown as typeof fetch;
    assert.equal(await checkPostingPage(JOB, at(COMPANY)), 'closed');
    assert.equal(await checkPostingPage(JOB, at(JOB)), 'open');
  });
});

describe("a company's Comeet page", () => {
  it('gives its open jobs with the plain link, not internal ones', async () => {
    const http = web({ [COMPANY]: companyPage([position('F6.A12', 'Automation Developer'), position('F6.A13', 'Internal Role', { is_internal: true })]) });
    const jobs = await createComeetPageAdapter('A1.B2C', 'epsilon').fetchJobs(http);
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0]!.externalId, 'A1.B2C:F6.A12', 'the same ID as the API board');
    assert.equal(jobs[0]!.url, JOB);
    assert.equal(jobs[0]!.company, 'Epsilon');
    assert.match(jobs[0]!.location, /Tel Aviv.*Israel/);
    assert.match(jobs[0]!.description, /^Description[\s\S]*Requirements/);
  });

  it('has nothing open when the page is gone, and fails rather than close jobs when it cannot be read', async () => {
    assert.deepEqual(await createComeetPageAdapter('A1.B2C', 'epsilon').fetchJobs(web({})), []);
    await assert.rejects(createComeetPageAdapter('A1.B2C', 'epsilon').fetchJobs(web({ [COMPANY]: '<html>new layout</html>' })), /no list of positions/);
  });
});

describe('Scout with the Comeet search', () => {
  let store: JobStore;
  let clock: Date;
  let asked: string[][];
  const config = SourcesSchema.parse({}).comeetSearch;
  const finder = (urls: string[]): ComeetFinder => ({ find: async (roles) => { asked.push(roles); return urls; } });
  const deps = (http: Http, urls: string[] | null, over: Partial<RunDeps['comeet'] & object> = {}): RunDeps => ({
    store, adapters: [], http, prefs: makePrefs(), logger: silentLogger, clock: () => clock, checkPage: async () => 'unknown', checkLinkedIn: null,
    comeet: { config, finder: urls ? finder(urls) : undefined, boardUids: [], ...over },
  });
  const job = (id = 'A1.B2C:F6.A12') => store.findByExternalId('comeet', id)!;

  beforeEach(() => { store = new JobStore(':memory:'); clock = NOW; asked = []; });

  it('finds a company from a shared link on a page, saves the plain link and only offers the referral', async () => {
    const channel = 'https://t.me/s/jobs';
    const http = web({ [channel]: `<a href="${SHARED.replace('&', '&amp;')}">`, [COMPANY]: companyPage([position('F6.A12', 'Automation Developer'), position('F6.A99', 'Integration Engineer')]) });
    const stats = await runScout(deps(http, [channel, 'https://www.linkedin.com/posts/x', 'https://www.facebook.com/x']));
    assert.deepEqual(stats.comeet, { searched: true, newCompanies: 1, companies: 1 });
    assert.deepEqual(http.opened, [channel, COMPANY], 'LinkedIn and Facebook are not opened');
    assert.equal(job().url, JOB);
    assert.equal(job().referralUrl, `${JOB}?coref=1.10.rE7_916`);
    assert.equal(job().useReferral, false);
    assert.equal(job('A1.B2C:F6.A99').referralUrl, null, 'a link shared for one job is not offered on another');
  });

  it('offers a link shared for the whole company on each of its jobs, but not other kinds of code', async () => {
    const http = web({ [COMPANY]: companyPage([position('F6.A12', 'Automation Developer')]) });
    await runScout(deps(http, [`${COMPANY}?coref=1.11.p96_7710`]));
    assert.equal(job().referralUrl, null);
    clock = new Date(NOW.getTime() + 21 * 3_600_000);
    await runScout(deps(http, [`${COMPANY}?coref=1.10.rF3_02E`]));
    assert.equal(job().referralUrl, `${JOB}?coref=1.10.rF3_02E`);
  });

  it('searches again only when due, reads known companies every run, and closes what they took down', async () => {
    const open = web({ [COMPANY]: companyPage([position('F6.A12', 'Automation Developer')]) });
    await runScout(deps(open, [JOB]));
    clock = new Date(NOW.getTime() + 3_600_000);
    const second = await runScout(deps(web({ [COMPANY]: companyPage([]) }), [JOB]));
    assert.equal(asked.length, 1);
    assert.equal(second.comeet!.searched, false);
    assert.equal(second.closed, 1);
    assert.ok(job().closedAt);
  });

  it('without a finder reads known companies, and when switched off does nothing', async () => {
    const http = web({ [COMPANY]: companyPage([position('F6.A12', 'Automation Developer')]) });
    await runScout(deps(http, [JOB]));
    assert.equal((await runScout(deps(http, null))).fetched, 1);
    assert.equal((await runScout(deps(http, [JOB], { config: { ...config, enabled: false } }))).comeet, null);
    assert.equal((await runScout(deps(http, null, { boardUids: ['A1.B2C'] }))).fetched, 0, 'a company you added as a board is read through its API');
  });

  it('a failed search is retried next run and never stops the others', async () => {
    const failing: ComeetFinder = { find: async () => { throw new Error('overloaded'); } };
    const http = web({ [COMPANY]: companyPage([]) });
    assert.equal((await runScout(deps(http, null, { finder: failing }))).comeet!.searched, false);
    assert.equal((await runScout(deps(http, [JOB]))).comeet!.searched, true);
  });

  it('takes the roles in turns', () => {
    const roles = ['a', 'b', 'c', 'd'];
    assert.equal(rolesFor(roles, NOW).length, 3);
    assert.notDeepEqual(rolesFor(roles, NOW), rolesFor(roles, new Date(NOW.getTime() + 86_400_000)));
    assert.deepEqual(rolesFor(['a'], NOW), ['a']);
  });
});

describe('the Comeet search itself', () => {
  it('returns only addresses from the results, searching Comeet and then the open web', async () => {
    const requests: Array<{ tools: Array<Record<string, unknown>>; messages: Array<{ content: string }> }> = [];
    const client = { beta: { messages: { create: async (req: (typeof requests)[number]) => {
      requests.push(req);
      return { stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 }, content: [
        { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: requests.length === 1 ? JOB : SHARED }] },
        { type: 'text', text: 'done https://www.comeet.com/jobs/made-up/AA.AAA' },
      ] };
    } } } };
    const urls = await new AnthropicComeetFinder({ client: client as never }).find(['Automation engineer'], 'israel');
    assert.deepEqual(urls, [JOB, SHARED]);
    assert.deepEqual(requests[0]!.tools[0]!.allowed_domains, ['comeet.com']);
    assert.ok((requests[1]!.tools[0]!.blocked_domains as string[]).includes('facebook.com'));
    assert.equal(requests[1]!.messages[0]!.content, 'comeet "coref=1.10" Automation engineer');
  });

  it('says so when web search fails', async () => {
    const client = { beta: { messages: { create: async () => ({ stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'web_search_tool_result', content: { type: 'web_search_tool_result_error', error_code: 'unavailable' } }] }) } } };
    await assert.rejects(new AnthropicComeetFinder({ client: client as never }).find(['x'], ''), /unavailable/);
  });
});
