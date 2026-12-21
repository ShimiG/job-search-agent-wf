/**
 * Sends log events to Axiom (https://axiom.co), so logs can be searched online.
 *
 * Self-contained on purpose: no dependencies and no imports from this project, so the file can be
 * copied as is into any Node 18+ project (it uses the built-in fetch). It is configured from three
 * environment variables:
 *
 *   AXIOM_TOKEN    An Axiom API token with ingest access to the dataset. Unset = nothing is sent.
 *   AXIOM_DATASET  The dataset the events go into.
 *   AXIOM_URL      Your organization's edge deployment. Default https://us-east-1.aws.edge.axiom.co;
 *                  use https://eu-central-1.aws.edge.axiom.co for an organization in the EU.
 *
 * Events are buffered and sent in batches (every second, or as soon as 200 are waiting), and what is
 * left is sent when the process is about to exit. Sending is best effort: a failed send prints one
 * warning and is dropped, and never throws into the code that logged.
 *
 * Usage:
 *   const axiom = axiomFromEnv();               // null when AXIOM_TOKEN or AXIOM_DATASET is unset
 *   axiom?.send({ level: 'info', msg: 'started' });
 *   await axiom?.flush();                       // optional: before a hard process.exit()
 */

export const AXIOM_DEFAULT_URL = 'https://us-east-1.aws.edge.axiom.co';

export interface AxiomOptions {
  token: string;
  dataset: string;
  /** Base URL of the edge deployment. Default AXIOM_DEFAULT_URL. */
  url?: string;
  /** Send once this many events are waiting. Default 200. */
  batchSize?: number;
  /** Send what's waiting at least this often, in ms. Default 1000. */
  intervalMs?: number;
  /** Swapped in by tests. Default the global fetch. */
  fetch?: typeof fetch;
  /** Where a failed send is reported, once. Default console.error. */
  onError?: (message: string) => void;
}

export interface AxiomSink {
  /** Queues one event. `_time` is set to now unless the event has one. */
  send(event: Record<string, unknown>): void;
  /** Sends everything queued so far. Resolves when the request is done; never rejects. */
  flush(): Promise<void>;
}

/** Events kept in memory at most, if Axiom can't be reached. The oldest are dropped past this. */
const MAX_QUEUED = 10_000;

export function createAxiomSink(opts: AxiomOptions): AxiomSink {
  const endpoint = `${(opts.url || AXIOM_DEFAULT_URL).replace(/\/+$/, '')}/v1/ingest/${encodeURIComponent(opts.dataset)}`;
  const batchSize = opts.batchSize ?? 200;
  const intervalMs = opts.intervalMs ?? 1000;
  const doFetch = opts.fetch ?? fetch;
  const report = opts.onError ?? ((m: string) => console.error(m));
  let queue: Record<string, unknown>[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight: Promise<void> = Promise.resolve();
  let warned = false;

  const post = async (events: Record<string, unknown>[]) => {
    try {
      const res = await doFetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${opts.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(events),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text().catch(() => '')).slice(0, 200)}`.trim());
      warned = false;
    } catch (err) {
      if (!warned) report(`Axiom: couldn't send ${events.length} log event(s) to ${endpoint}: ${err instanceof Error ? err.message : String(err)}`);
      warned = true;
    }
  };

  const flush = (): Promise<void> => {
    if (timer) clearTimeout(timer);
    timer = null;
    if (queue.length) {
      const batch = queue;
      queue = [];
      // One request at a time, so batches arrive in order.
      inFlight = inFlight.then(() => post(batch));
    }
    return inFlight;
  };

  // Send what's left when the event loop empties. beforeExit doesn't fire on process.exit() or a
  // signal: call flush() yourself first in those cases.
  const onBeforeExit = () => {
    if (queue.length) void flush();
  };
  process.on('beforeExit', onBeforeExit);

  return {
    send(event) {
      queue.push({ _time: new Date().toISOString(), ...event });
      if (queue.length > MAX_QUEUED) queue.splice(0, queue.length - MAX_QUEUED);
      if (queue.length >= batchSize) void flush();
      else if (!timer) {
        timer = setTimeout(() => void flush(), intervalMs);
        // A pending send shouldn't keep a finished program running: beforeExit picks it up.
        timer.unref?.();
      }
    },
    flush,
  };
}

let shared: AxiomSink | null = null;

/**
 * One sink per process from AXIOM_TOKEN, AXIOM_DATASET and AXIOM_URL, or null while either of the
 * first two is unset (so a call made before your .env is loaded doesn't turn Axiom off for good).
 */
export function axiomFromEnv(env: NodeJS.ProcessEnv = process.env): AxiomSink | null {
  if (shared) return shared;
  const token = env.AXIOM_TOKEN?.trim();
  const dataset = env.AXIOM_DATASET?.trim();
  if (token && dataset) shared = createAxiomSink({ token, dataset, url: env.AXIOM_URL?.trim() });
  return shared;
}
