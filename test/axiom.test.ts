import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createAxiomSink } from '../src/util/axiom.ts';

type Call = { url: string; init: RequestInit };

const fakeFetch = (calls: Call[], status = 200) =>
  (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init! });
    return new Response(status === 200 ? '{"ingested":1}' : 'nope', { status });
  }) as typeof fetch;

describe('sending logs to Axiom', () => {
  it('posts queued events as one JSON array to the dataset, with the token', async () => {
    const calls: Call[] = [];
    const sink = createAxiomSink({ token: 'xaat-1', dataset: 'my logs', url: 'https://eu-central-1.aws.edge.axiom.co/', fetch: fakeFetch(calls) });
    sink.send({ level: 'info', msg: 'one' });
    sink.send({ _time: '2026-01-01T00:00:00.000Z', level: 'warn', msg: 'two' });
    await sink.flush();
    assert.equal(calls.length, 1);
    assert.equal(calls[0]!.url, 'https://eu-central-1.aws.edge.axiom.co/v1/ingest/my%20logs');
    assert.equal((calls[0]!.init.headers as Record<string, string>).Authorization, 'Bearer xaat-1');
    const body = JSON.parse(String(calls[0]!.init.body)) as Record<string, unknown>[];
    assert.deepEqual(body.map((e) => e.msg), ['one', 'two']);
    assert.match(String(body[0]!._time), /^\d{4}-\d{2}-\d{2}T/);
    assert.equal(body[1]!._time, '2026-01-01T00:00:00.000Z');
  });

  it('sends as soon as a batch is full, and sends nothing when the queue is empty', async () => {
    const calls: Call[] = [];
    const sink = createAxiomSink({ token: 't', dataset: 'd', batchSize: 2, fetch: fakeFetch(calls) });
    sink.send({ msg: 'a' });
    sink.send({ msg: 'b' });
    await sink.flush();
    assert.equal(calls.length, 1);
    assert.ok(calls[0]!.url.startsWith('https://us-east-1.aws.edge.axiom.co/v1/ingest/'));
    await sink.flush();
    assert.equal(calls.length, 1);
  });

  it('reports a failed send once and never throws', async () => {
    const calls: Call[] = [];
    const errors: string[] = [];
    const sink = createAxiomSink({ token: 't', dataset: 'd', fetch: fakeFetch(calls, 403), onError: (m) => errors.push(m) });
    sink.send({ msg: 'a' });
    await sink.flush();
    sink.send({ msg: 'b' });
    await sink.flush();
    assert.equal(calls.length, 2);
    assert.equal(errors.length, 1);
    assert.match(errors[0]!, /HTTP 403/);
  });
});
