import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, it } from 'node:test';
import { JobStore } from '../src/db/store.ts';
import { normalizeJobUrl } from '../src/pipeline/applied.ts';
import { addManualJob } from '../src/pipeline/manual.ts';
import { buildProfile, forModel, planDeterministic, resolveApplyUrl } from '../src/submit/answers.ts';
import { SubmitFileSchema, type FormField } from '../src/submit/schema.ts';
import { splitReferral } from '../src/util/referral.ts';
import { makeJob, makePrefs, NOW } from './helpers.ts';
import { exampleCv } from './tailor-helpers.ts';

const JOB = 'https://www.comeet.com/jobs/epsilon/A1.B2C/automation-developer/F6.A12';
const SHARED = `${JOB}?coref=1.10.rE7_916&t=1762249566738`;
const REFERRAL = `${JOB}?coref=1.10.rE7_916`;
const now = NOW.toISOString();

describe('referral links', () => {
  let store: JobStore;
  beforeEach(() => { store = new JobStore(':memory:'); });

  it('are split from the address, leaving other links alone', () => {
    assert.deepEqual(splitReferral(SHARED), { plain: JOB, referral: REFERRAL });
    assert.deepEqual(splitReferral(`${JOB}?coref=1.11.p96_7710`), { plain: JOB, referral: null });
    assert.deepEqual(splitReferral('https://x.com/a?t=5'), { plain: 'https://x.com/a?t=5', referral: null });
    assert.equal(normalizeJobUrl(SHARED), normalizeJobUrl(JOB), 'the same job page');
  });

  it('never become where to apply by themselves, however they arrive', () => {
    const viaUpsert = store.upsert(makeJob({ url: SHARED }), now).id;
    const viaLookup = store.upsert(makeJob({ externalId: 'acme:2' }), now).id;
    store.saveEnrichment(viaLookup, { description: 'd', postingUrl: SHARED, applyUrl: SHARED }, now);
    const viaPage = store.upsert(makeJob({ externalId: 'acme:3' }), now).id;
    store.setApplyUrl(viaPage, SHARED, now);
    for (const id of [viaUpsert, viaLookup, viaPage]) {
      const job = store.get(id)!;
      assert.equal(resolveApplyUrl(job), JOB);
      assert.equal(job.referralUrl, REFERRAL);
      store.setUseReferral(id, true);
      assert.equal(resolveApplyUrl(store.get(id)!), REFERRAL);
      store.setUseReferral(id, false);
      assert.equal(resolveApplyUrl(store.get(id)!), JOB);
    }
    assert.equal(store.findByUrl(SHARED)?.id, viaPage);
  });

  it('a choice survives later runs, and one cannot be made without a link', () => {
    const { id } = store.upsert(makeJob({ url: SHARED }), now);
    store.setUseReferral(id, true);
    store.upsert(makeJob({ url: `${JOB}?coref=1.10.r00_000`, description: 'changed' }), now);
    assert.equal(resolveApplyUrl(store.get(id)!), REFERRAL);
    const other = store.upsert(makeJob({ externalId: 'acme:9' }), now).id;
    store.setUseReferral(other, true);
    assert.equal(store.get(other)!.useReferral, false);
  });

  it('already saved as an address are cleaned when the database is upgraded', () => {
    const { id } = store.upsert(makeJob(), now);
    store.db.prepare('UPDATE jobs SET apply_url = ?, posting_url = ? WHERE id = ?').run(SHARED, SHARED, id);
    store.db.pragma('user_version = 12');
    (store as unknown as { migrate(): void }).migrate();
    const job = store.get(id)!;
    assert.deepEqual([job.applyUrl, job.postingUrl, job.referralUrl, job.useReferral], [JOB, JOB, REFERRAL, false]);
  });

  it('pasted when adding a job are kept, not used', async () => {
    const read: string[] = [];
    const posting = { title: 'Automation Developer', company: 'Epsilon', description: 'Build automations.' };
    const r = await addManualJob({ url: SHARED }, {
      store, prefs: makePrefs(), now: () => NOW,
      readPage: async (url) => { read.push(url); return { ok: true, posting, finalUrl: url, cost: 0 }; },
      readPasted: async () => { throw new Error('not used'); },
    });
    assert.ok(r.ok && r.referral);
    assert.deepEqual(read, [JOB]);
    assert.equal(resolveApplyUrl(store.get(r.id)!), JOB);
    assert.equal(store.get(r.id)!.referralUrl, REFERRAL);
  });
});

describe('questions on an application through a referral link', () => {
  const answers = SubmitFileSchema.parse(JSON.parse(readFileSync(new URL('../examples/submit.json', import.meta.url), 'utf8')));
  const f = (label: string, options: string[] = []): FormField => ({ key: label, label, kind: options.length ? 'select' : 'text', required: true, options, name: '' });
  const plan = (field: FormField, use: boolean) =>
    planDeterministic([field], {
      job: { title: 'Dev', company: 'Epsilon', location: 'Israel', referralUrl: REFERRAL, useReferral: use },
      profile: buildProfile(exampleCv(), answers, { email: 'a@b.c', phone: '1' }), answers, documents: { cvPdf: null, letterPdf: null, letterText: '' },
    });

  it('"How did you hear" matches the link, and stays your usual answer without it', () => {
    const q = 'How did you hear about us?';
    assert.equal(plan(f(q), true)[0]!.value, "An employee's referral link");
    assert.equal(plan(f(q, ['LinkedIn', 'Employee Referral', 'Other']), true)[0]!.value, 'Employee Referral');
    assert.equal(plan(f(q), false)[0]!.value, 'Company careers page');
  });

  it('who referred you, or a list with no fitting option, is left to you and never sent to the model', () => {
    for (const field of [f('Who referred you?'), f('How did you hear about us?', ['LinkedIn', 'A friend'])]) {
      const p = plan(field, true);
      assert.equal(p[0]!.value, '');
      assert.deepEqual(forModel(p), []);
    }
  });
});
