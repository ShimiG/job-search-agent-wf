import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { AnthropicEnricher, checkApplyUrl, enrichCost, linkToCompanyPage, overlap, pagesToOpen, type PageReader } from '../src/llm/enrich.ts';

const description = `You'll join the AI Platform team building agentic workflows and tooling for our R&D organization.
Requirements: experience building agentic systems, strong TypeScript or Python, and production LLM integrations.
Nice to have: evaluation pipelines and developer tooling.`;
const page = `Careers at Acme. AI Transformation Engineer, Tel Aviv. ${description} Apply now.`;
const job = { title: 'AI Transformation Engineer', company: 'Acme', location: 'Tel Aviv', url: 'https://www.linkedin.com/jobs/view/1/' };

const comeet = 'https://www.comeet.com/jobs/acme/A1.B2C/ai-transformation-engineer/C3.D4E';
const copy = 'https://freehire.me/jobs/ai-transformation-engineer-acme-x1';

/** A Claude client: the search step reports `urls` out of `results`; copying returns the description. */
function fakeClient(results: string[], urls: string[]) {
  const calls = { search: 0, copy: 0 };
  const client = {
    beta: {
      messages: {
        create: async (req: { tools: Array<{ type?: string; name: string }> }) => {
          calls.search++;
          assert.ok(!req.tools.some((t) => t.name === 'web_fetch'), 'Claude does not fetch pages');
          return {
            stop_reason: 'tool_use',
            usage: { input_tokens: 2000, output_tokens: 150, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, server_tool_use: { web_search_requests: 1 } },
            content: [
              { type: 'web_search_tool_result', content: results.map((url) => ({ type: 'web_search_result', url })) },
              { type: 'tool_use', name: 'report_pages', input: { urls, note: 'found it' } },
            ],
          };
        },
      },
    },
    messages: {
      parse: async () => {
        calls.copy++;
        return {
          stop_reason: 'end_turn',
          usage: { input_tokens: 1000, output_tokens: 200 },
          parsed_output: { is_job_posting: true, title: job.title, company: 'Acme', location: 'Tel Aviv', workplace_type: 'hybrid', date_posted: '', description },
        };
      },
    },
  };
  return { client: client as never, calls };
}

/** Pages by address; `opened` records what was read. */
function reader(pages: Record<string, { text: string; links?: string[] }>) {
  const opened: string[] = [];
  const read: PageReader = async (url) => {
    opened.push(url);
    const p = pages[url];
    if (!p) throw new Error('could not open the page');
    return { text: p.text, finalUrl: url, links: p.links ?? [] };
  };
  return { read, opened };
}

describe('full posting lookup', () => {
  it("reads the company's page itself (Comeet included) and returns it as where to apply", async () => {
    const { client, calls } = fakeClient([copy, comeet], [copy, comeet]);
    const { read, opened } = reader({ [comeet]: { text: page }, [copy]: { text: page } });
    const r = await new AnthropicEnricher({ client, readPage: read }).find(job);
    assert.equal(r.posting?.url, comeet);
    assert.equal(r.applyUrl, comeet);
    assert.deepEqual(opened, [comeet], "the company's page is opened first, and is enough");
    assert.deepEqual(calls, { search: 1, copy: 1 });
    assert.equal(r.usage.model, 'claude-haiku-5-5', 'Haiku by default');
    assert.ok(enrichCost(r.usage) > 0.01 && enrichCost(r.usage) < 0.02, `a search and a small copy: ${enrichCost(r.usage)}`);
  });

  it("follows a copy site's link to the company's page", async () => {
    const greenhouse = 'https://job-boards.greenhouse.io/acme/jobs/123';
    const { client } = fakeClient([copy], [copy]);
    const { read, opened } = reader({
      [copy]: { text: page, links: ['https://freehire.me/', 'https://acme.com/', greenhouse] },
      [greenhouse]: { text: page },
    });
    const r = await new AnthropicEnricher({ client, readPage: read }).find(job);
    assert.deepEqual(opened, [copy, greenhouse]);
    assert.equal(r.applyUrl, greenhouse);
    assert.equal(r.posting?.url, greenhouse);
  });

  it('keeps the posting from a copy when the company page has none, and never opens made-up links', async () => {
    const { client } = fakeClient([copy], [copy, 'https://boards.greenhouse.io/acme/jobs/999']);
    const { read, opened } = reader({ [copy]: { text: page } });
    const r = await new AnthropicEnricher({ client, readPage: read }).find(job);
    assert.deepEqual(opened, [copy], 'the Greenhouse link was not in the search results');
    assert.equal(r.posting?.url, copy);
    assert.equal(r.applyUrl, undefined);
  });

  it("gives the company's page as where to apply even when it can't be read", async () => {
    const { client } = fakeClient([comeet], [comeet]);
    const { read } = reader({});
    const r = await new AnthropicEnricher({ client, readPage: read }).find(job);
    assert.equal(r.posting, null);
    assert.equal(r.applyUrl, comeet);
    assert.match(r.reason, /could not open/);
  });

  it('reports a closed job only when the page about it says so', async () => {
    const { client } = fakeClient([comeet], [comeet]);
    const { read } = reader({ [comeet]: { text: `${job.title}. This position is no longer accepting applications.` } });
    const r = await new AnthropicEnricher({ client, readPage: read }).find(job);
    assert.equal(r.closed, true);
    const other = reader({ [comeet]: { text: 'Product Marketing Manager. This position is no longer accepting applications.' } });
    const r2 = await new AnthropicEnricher({ client: fakeClient([comeet], [comeet]).client, readPage: other.read }).find(job);
    assert.notEqual(r2.closed, true, 'a different job closing says nothing about this one');
  });

  it('opens only pages from the search results, never blocked sites, company pages first', () => {
    const seen = new Set([copy, `${comeet}/`, 'https://www.linkedin.com/jobs/view/1/']);
    assert.deepEqual(pagesToOpen([copy, comeet, 'https://www.linkedin.com/jobs/view/1/', 'https://acme.com/made-up'], 'Acme', seen), [`${comeet}/`, copy]);
  });

  it("finds a copy's link to the company's job page, not its home page", () => {
    assert.equal(linkToCompanyPage(['https://acme.com/', 'https://acme.com/careers/ai-engineer', 'https://other.io/jobs/1'], 'Acme'), 'https://acme.com/careers/ai-engineer');
    assert.equal(linkToCompanyPage(['https://acme.com/', 'https://freehire.me/jobs/2'], 'Acme'), undefined);
    assert.equal(linkToCompanyPage(['https://acme.com/careers/x', 'https://jobs.lever.co/acme/abc'], 'Acme'), 'https://jobs.lever.co/acme/abc', 'an ATS link first');
  });

  it("accepts an apply page only on an ATS or the company's own site, and only one it saw", () => {
    const seen = new Set(['https://www.comeet.com/jobs/voyantis/86.00B/ai-native-software-engineer/89.E6C', 'https://voyantis.ai/careers/ai-engineer', 'https://freehire.me/jobs/ai-engineer-voyantis']);
    assert.ok(checkApplyUrl('https://www.comeet.com/jobs/voyantis/86.00B/ai-native-software-engineer/89.E6C', 'Voyantis', seen));
    assert.ok(checkApplyUrl('https://voyantis.ai/careers/ai-engineer', 'Voyantis', seen), "the company's own domain");
    assert.equal(checkApplyUrl('https://freehire.me/jobs/ai-engineer-voyantis', 'Voyantis', seen), undefined, 'a copy site has no form');
    assert.equal(checkApplyUrl('https://job-boards.greenhouse.io/voyantis/jobs/1', 'Voyantis', seen), undefined, 'never seen: could be made up');
    assert.equal(checkApplyUrl('https://www.linkedin.com/jobs/view/1/', 'Voyantis', new Set(['https://www.linkedin.com/jobs/view/1/'])), undefined);
  });

  it('measures how much of a description is on the page, in any language', () => {
    assert.equal(overlap('מפתח מערכות בינה מלאכותית', 'דרוש מפתח מערכות בינה מלאכותית לצוות'), 1);
    assert.ok(overlap(description, page) > 0.95);
  });
});
