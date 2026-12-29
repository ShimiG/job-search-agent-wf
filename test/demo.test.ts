import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { resolvePaths } from '../src/config.ts';
import { JobStore } from '../src/db/store.ts';
import { demoSubmit, demoTailor } from '../src/demo/agents.ts';
import { DEMO_ACTIONS, demoPage, useDemoPaths } from '../src/demo/mode.ts';
import { sandboxContext } from '../src/demo/sandbox.ts';
import { seedDemo } from '../src/demo/seed.ts';
import { DemoSessions } from '../src/demo/sessions.ts';
import type { VerificationReport } from '../src/tailor/schema.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NOW = new Date('2026-12-21T09:00:00Z');

describe('demo seed', () => {
  let dir: string;
  before(async () => {
    dir = path.join(mkdtempSync(path.join(tmpdir(), 'demo-')), 'seed');
    await seedDemo(dir, NOW);
  });

  const inSeed = <T>(fn: (store: JobStore) => T | Promise<T>) =>
    sandboxContext.run({ id: 'test', configDir: path.join(dir, 'config'), dataDir: path.join(dir, 'data') }, async () => {
      const store = new JobStore(resolvePaths().db);
      try {
        return await fn(store);
      } finally {
        store.close();
      }
    });

  it('fills every stage of the review page', async () => {
    const counts = await inSeed((store) => store.statusCounts());
    assert.deepEqual(counts, { shortlisted: 4, low_score: 3, filtered_out: 3, tailored: 2, needs_manual: 1, submitted: 4 });
  });

  it('uses the fictional CV and writes only into its own folder', () => {
    assert.ok(existsSync(path.join(dir, 'data', 'master-cv.json')));
    assert.deepEqual(readdirSync(dir).sort(), ['config', 'data']);
  });

  it('shows the fact-check reverting an overstated bullet', async () => {
    const report = await inSeed((store) => {
      const job = store.findByExternalId('lever', 'demo:nimbusly')!;
      return store.latestApplication(job.id)!.verification as VerificationReport;
    });
    assert.ok(report.issues.some((i) => i.where === 'bullet:acme-northwind-owner' && i.severity === 'fixed'));
    assert.equal(report.ok, true);
  });

  it('tailors a newly picked job and hands Workday jobs back to you', async () => {
    await inSeed(async (store) => {
      const fernhill = store.findByExternalId('greenhouse', 'demo:fernhill')!;
      store.setStatus(fernhill.id, 'selected', null, 'user', NOW.toISOString());
      const stats = await demoTailor(store, [fernhill.id], NOW);
      assert.equal(stats.tailored, 1);
      assert.equal(store.get(fernhill.id)!.status, 'tailored');

      const meridian = store.findByExternalId('workday', 'demo:meridian')!;
      store.setStatus(meridian.id, 'approved', null, 'user', NOW.toISOString());
      demoSubmit(store, [meridian.id], 'auto', NOW);
      assert.equal(store.get(meridian.id)!.status, 'needs_manual');
    });
  });
});

describe('demo sessions', () => {
  it('gives each visitor their own copy and removes idle ones', async () => {
    const base = mkdtempSync(path.join(tmpdir(), 'demo-sessions-'));
    const seed = path.join(base, 'seed');
    await seedDemo(seed, NOW);
    const sessions = new DemoSessions(path.join(base, 'sessions'), seed, { maxSessions: 3, idleMs: 3_600_000 });
    const a = sessions.open(DemoSessions.newId());
    const b = sessions.open(DemoSessions.newId());
    assert.notEqual(a.dataDir, b.dataDir);
    writeFileSync(path.join(a.dataDir, 'marker'), 'x');
    const store = new JobStore(path.join(a.dataDir, 'scout.db'));
    const dirs = store.allApplications().map((x) => x.dir);
    store.close();
    assert.ok(dirs.length > 0 && dirs.every((d) => d.startsWith(path.dirname(a.dataDir) + path.sep) && existsSync(d)));
    assert.ok(!existsSync(path.join(b.dataDir, 'marker')));

    const old = new Date(Date.now() - 2 * 3_600_000);
    utimesSync(path.dirname(a.dataDir), old, old);
    assert.deepEqual(sessions.sweep(), [path.basename(path.dirname(a.dataDir))]);
    assert.throws(() => sessions.open('../../etc'), /invalid/);
  });
});

describe('demo mode', () => {
  it('never offers actions that read your files, call Claude for real or reach other sites', () => {
    for (const action of ['cvParse', 'cvSave', 'certificateAdd', 'certificateRemove', 'addJob', 'useLink', 'findApplyPage', 'end']) {
      assert.ok(!DEMO_ACTIONS.has(action), action);
    }
  });

  it('drops secrets and points away from your own folders', () => {
    const saved = { ...process.env };
    try {
      process.env.ANTHROPIC_API_KEY = 'sk-test';
      process.env.IMAP_PASSWORD = 'secret';
      process.env.SCOUT_DATA_DIR = 'data';
      useDemoPaths('/app');
      assert.equal(process.env.ANTHROPIC_API_KEY, undefined);
      assert.equal(process.env.IMAP_PASSWORD, undefined);
      assert.equal(process.env.SCOUT_DATA_DIR, path.join('/app', '.demo', 'seed', 'data'));
    } finally {
      process.env = saved;
    }
  });

  it('adds the demo notice to the page', () => {
    assert.match(demoPage('<html><style></style><body><main></main></body></html>'), /<body>\n<div class="demo-banner"/);
  });
});

describe('demo server', () => {
  let server: ChildProcess;
  const port = 4600 + Math.floor(Math.random() * 300);
  const base = `http://127.0.0.1:${port}`;
  const cookie: Record<string, string> = {};
  const call = async (pathname: string, body?: unknown, who = 'a') => {
    const res = await fetch(base + pathname, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', origin: base, ...(cookie[who] ? { cookie: cookie[who] } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie[who] = set.split(';')[0]!;
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  };

  before(async () => {
    const env = { ...process.env, DEMO_MODE: 'true', PORT: String(port), DEMO_DIR: mkdtempSync(path.join(tmpdir(), 'demo-server-')), ANTHROPIC_API_KEY: 'sk-should-be-dropped' };
    server = spawn(process.execPath, ['--import', 'tsx', path.join(root, 'src', 'review', 'server.ts')], { cwd: root, env, stdio: 'ignore' });
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(base + '/healthz')).ok) return;
      } catch {
        await new Promise((r) => setTimeout(r, 200));
      }
    }
    throw new Error('demo server did not start');
  });
  after(() => server.kill());

  it('refuses actions outside the demo list', async () => {
    await call('/api/state');
    for (const action of ['cvParse', 'addJob', 'useLink', 'findApplyPage', 'certificateAdd']) {
      const res = await call(`/api/${action}`, { url: 'https://example.com', name: 'x', data: '' });
      assert.equal(res.status, 403, action);
      assert.equal(res.body.demo, true);
    }
  });

  it("keeps one visitor's changes out of another's view", async () => {
    const before = await call('/api/state', undefined, 'b');
    const shortlist = before.body.shortlist as Array<{ id: number }>;
    await call('/api/remove', { id: shortlist[0]!.id }, 'a');
    assert.equal(((await call('/api/state', undefined, 'a')).body.shortlist as unknown[]).length, shortlist.length - 1);
    assert.equal(((await call('/api/state', undefined, 'b')).body.shortlist as unknown[]).length, shortlist.length);
  });

  it('says when Scout last ran, and updates it after a run', async () => {
    const at = async () => String((await call('/api/state', undefined, 'c')).body.lastScoutAt);
    const seeded = await at();
    assert.ok(Date.parse(seeded) < Date.now());
    const started = Date.now();
    assert.equal((await call('/api/run', { mode: 'assist' }, 'c')).status, 200);
    let latest = await at();
    for (let i = 0; i < 50 && latest === seeded; i++) {
      await new Promise((r) => setTimeout(r, 200));
      latest = await at();
    }
    assert.ok(Date.parse(latest) >= started);
  });

  it('refuses actions posted from another site', async () => {
    const res = await fetch(base + '/api/remove', { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example', cookie: cookie.a! }, body: '{"id":1}' });
    assert.equal(res.status, 403);
  });
});
