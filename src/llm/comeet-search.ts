import Anthropic from '@anthropic-ai/sdk';
import type { SourcesConfig } from '../config.ts';
import type { ComeetDeps, ComeetFinder } from '../sources/comeet-pages.ts';
import { timed, type CostMeter } from './cost.ts';
import { BLOCKED_DOMAINS } from './enrich.ts';

/*
 * Finds Comeet careers pages with Claude's web search. Claude only runs the searches: the addresses are
 * taken from the results themselves, never from what it writes, so it can't make one up.
 */

const INSTRUCTIONS = `Run one web search for each query you are given, exactly as written, and nothing else. When every query has been searched, reply "done". Don't summarize the results.`;

const isHaiku = (model: string) => model.startsWith('claude-haiku');

type Domains = { allowed_domains: string[] } | { blocked_domains: string[] };

export class AnthropicComeetFinder implements ComeetFinder {
  private readonly client: Pick<Anthropic, 'beta'>;
  private readonly model: string;
  private readonly meter?: CostMeter;

  constructor(opts: { model?: string; client?: Pick<Anthropic, 'beta'>; meter?: CostMeter } = {}) {
    this.client = opts.client ?? new Anthropic({ maxRetries: 3, timeout: 180_000 });
    this.model = opts.model || 'claude-haiku-5-5';
    this.meter = opts.meter;
  }

  /** Comeet's own pages for each role, then pages where employees shared their links. */
  async find(roles: string[], place: string): Promise<string[]> {
    const onComeet = await this.search(roles.map((r) => `${r} ${place}`.trim()), { allowed_domains: ['comeet.com'] });
    // Facebook's terms forbid automated access, so its pages couldn't be opened anyway.
    const shared = await this.search(roles.slice(0, 2).map((r) => `comeet "coref=1.10" ${r}`), { blocked_domains: [...BLOCKED_DOMAINS, 'facebook.com', 'instagram.com'] });
    return [...new Set([...onComeet, ...shared])];
  }

  private async search(queries: string[], domains: Domains): Promise<string[]> {
    if (!queries.length) return [];
    const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: queries.join('\n') }];
    const urls: string[] = [];
    // Searches run server-side; a long turn pauses and is resumed by sending it back.
    for (let turn = 0; turn < 3; turn++) {
      const message = await timed(this.meter, 'discover', this.model, () =>
        this.client.beta.messages.create({
          model: this.model,
          max_tokens: 4000,
          ...(isHaiku(this.model) ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
          output_config: { effort: 'low' },
          cache_control: { type: 'ephemeral' },
          system: INSTRUCTIONS,
          tools: [{ type: 'web_search_20250305', name: 'web_search', max_uses: queries.length, ...domains }],
          messages,
        }),
      );
      this.meter?.record('discover', this.model, message.usage);
      for (const block of message.content) {
        if (block.type !== 'web_search_tool_result') continue;
        if (Array.isArray(block.content)) urls.push(...block.content.map((r) => r.url));
        else if (!urls.length) throw new Error(`web search failed (${block.content.error_code})`);
      }
      if (message.stop_reason !== 'pause_turn') break;
      messages.push({ role: 'assistant', content: message.content });
    }
    return urls;
  }
}

/** The Comeet part of a Scout run. `search` null: a run without Claude, which only reads companies already found. */
export function comeetDeps(sources: SourcesConfig, search: { model?: string; meter?: CostMeter } | null): ComeetDeps {
  return {
    config: sources.comeetSearch,
    finder: search && process.env.ANTHROPIC_API_KEY ? new AnthropicComeetFinder(search) : undefined,
    boardUids: sources.boards.flatMap((b) => (b.ats === 'comeet' && b.enabled ? [b.uid] : [])),
  };
}
