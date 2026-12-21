import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { resolvePaths } from '../config.ts';
import { JobStore } from '../db/store.ts';
import { addDemoJob, demoSubmit, demoTailor, saveReply } from './agents.ts';
import { DEMO_JOBS } from './data.ts';
import { sandboxContext } from './sandbox.ts';

/*
 * Builds the demo's starting point: config, the fictional CV and a database with jobs at every
 * stage, dated relative to now so the page looks like a live search. Writes only to the folders it
 * is given, never to your own config/ and data/.
 *
 *   npx tsx src/demo/seed.ts [folder]       # into .demo/seed by default
 */

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const DAY = 86_400_000;

export async function seedDemo(dir: string, now = new Date()): Promise<void> {
  const configDir = path.join(dir, 'config');
  const dataDir = path.join(dir, 'data');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(configDir, { recursive: true });
  mkdirSync(dataDir, { recursive: true });

  const json = (file: string) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
  const write = (file: string, value: unknown) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n');

  copyFileSync(path.join(root, 'evals', 'cv.json'), path.join(dataDir, 'master-cv.json'));
  copyFileSync(path.join(root, 'examples', 'preferences.json'), path.join(configDir, 'preferences.json'));
  copyFileSync(path.join(root, 'examples', 'sources.json'), path.join(configDir, 'sources.json'));
  const tailor = json('examples/tailor.json');
  write(path.join(configDir, 'tailor.json'), { ...tailor, contact: { email: 'dana.levi@example.com', phone: '+972-50-000-0000' }, pdf: { ...tailor.pdf, enabled: false } });
  const submit = json('examples/submit.json');
  write(path.join(configDir, 'submit.json'), {
    ...submit, autoSubmit: true, requireApproval: true,
    profile: { ...submit.profile, firstName: 'Dana', lastName: 'Levi', email: 'dana.levi@example.com', city: 'Ramat Gan' },
  });

  await sandboxContext.run({ id: 'seed', configDir, dataDir }, async () => {
    const store = new JobStore(resolvePaths().db);
    try {
      const at = (daysAgo: number, hours = 0) => new Date(now.getTime() - daysAgo * DAY + hours * 3_600_000);
      const run = store.startRun('scout', at(0, -2).toISOString());

      for (const d of DEMO_JOBS.filter((j) => j.stage !== 'reserve')) {
        const id = addDemoJob(store, d, now);
        if (['shortlist', 'low', 'filtered'].includes(d.stage)) continue;

        // Picked a day after it was found, tailored at once.
        const picked = at(d.age - 1);
        store.setStatus(id, 'selected', null, 'user', picked.toISOString());
        await demoTailor(store, [id], new Date(picked.getTime() + 120_000));
        if (d.stage === 'ready') continue;

        const sent = new Date(picked.getTime() + 3_600_000);
        store.setStatus(id, 'approved', 'approved on the review page', 'user', sent.toISOString());
        demoSubmit(store, [id], 'auto', sent);
        for (const r of d.replies ?? []) {
          const job = store.get(id)!;
          saveReply(store, job, r, new Date(sent.getTime() + r.daysAfter * DAY + (r.daysAfter ? 5 : 0.02) * 3_600_000));
        }
      }
      store.finishRun(run, { fetched: DEMO_JOBS.length }, at(0, -1.9).toISOString());
      const archiver = store.startRun('archiver', at(0, -1).toISOString());
      store.finishRun(archiver, { read: 12 }, at(0, -1).toISOString());
    } finally {
      store.close();
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.resolve(process.argv[2] ?? path.join(root, '.demo', 'seed'));
  await seedDemo(dir);
  console.log(`Demo data written to ${dir}`);
}
