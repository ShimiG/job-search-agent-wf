import { sleep } from '../util/limiter.ts';

export interface Http {
  getJson(url: string): Promise<unknown>;
  /** A web page's HTML. */
  getText?(url: string, opts?: { retries?: number }): Promise<string>;
  /** For the few public APIs that list jobs with a POST (Workday). */
  postJson?(url: string, body: unknown): Promise<unknown>;
}

export class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly url: string,
  ) {
    super(message);
  }
}

export interface FetchHttpOptions {
  timeoutMs?: number;
  retries?: number;
  baseDelayMs?: number;
  userAgent?: string;
  fetchImpl?: typeof fetch;
}

/** fetch() wrapper: timeouts, retries on network errors / 429 / 5xx, honors Retry-After. */
export class FetchHttp implements Http {
  private readonly timeoutMs: number;
  private readonly retries: number;
  private readonly baseDelayMs: number;
  private readonly userAgent: string;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: FetchHttpOptions = {}) {
    this.timeoutMs = opts.timeoutMs ?? 20_000;
    this.retries = opts.retries ?? 3;
    this.baseDelayMs = opts.baseDelayMs ?? 1_000;
    this.userAgent = opts.userAgent ?? 'job-scout/0.1 (personal job search tool)';
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  getJson(url: string): Promise<unknown> {
    return this.request(url);
  }

  postJson(url: string, body: unknown): Promise<unknown> {
    return this.request(url, body);
  }

  async getText(url: string, opts: { retries?: number } = {}): Promise<string> {
    return (await this.request(url, undefined, { text: true, retries: opts.retries })) as string;
  }

  private async request(url: string, body?: unknown, opts: { text?: boolean; retries?: number } = {}): Promise<unknown> {
    let lastError: Error | undefined;
    const retries = opts.retries ?? this.retries;
    for (let attempt = 0; attempt <= retries; attempt++) {
      if (attempt > 0) await sleep(this.backoff(attempt, lastError));
      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          method: body === undefined ? 'GET' : 'POST',
          headers: {
            Accept: opts.text ? 'text/html' : 'application/json',
            'User-Agent': this.userAgent,
            ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
          signal: AbortSignal.timeout(this.timeoutMs),
        });
      } catch (err) {
        lastError = new HttpError(`Network error: ${(err as Error).message}`, null, url);
        continue;
      }
      if (res.ok) {
        if (opts.text) return await res.text();
        try {
          return await res.json();
        } catch {
          throw new HttpError('Response was not valid JSON', res.status, url);
        }
      }
      const error = new HttpError(`HTTP ${res.status} ${res.statusText}`.trim(), res.status, url);
      if (res.status === 429 || res.status >= 500) {
        const retryAfter = Number(res.headers.get('retry-after'));
        lastError = Object.assign(error, { retryAfterMs: Number.isFinite(retryAfter) ? retryAfter * 1000 : 0 });
        continue;
      }
      // 4xx other than 429: retrying won't help. A 404 almost always means a wrong board token.
      if (res.status === 404 && !opts.text) error.message += ' (board not found: check the token in config/sources.json)';
      throw error;
    }
    throw lastError ?? new HttpError('Request failed', null, url);
  }

  private backoff(attempt: number, err?: Error): number {
    const retryAfterMs = (err as { retryAfterMs?: number } | undefined)?.retryAfterMs ?? 0;
    const exp = this.baseDelayMs * 2 ** (attempt - 1);
    const jitter = Math.random() * this.baseDelayMs * 0.25;
    return Math.min(Math.max(retryAfterMs, exp + jitter), 60_000);
  }
}
