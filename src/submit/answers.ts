import type { MasterCv } from '../config.ts';
import { CERTIFICATE_TYPES, type CertificateType } from '../cv/certificates.ts';
import type { TailorConfig } from '../tailor/schema.ts';
import type { JobRow } from '../types.ts';
import { containsKeyword } from '../util/text.ts';
import type { AnswersConfig, FieldKind, FormField, PlannedAnswer } from './schema.ts';

// ---------------------------------------------------------------- platforms

export interface Platform {
  name: string;
  /** Sites where the Submitter must not act: accounts, CAPTCHAs on every form, or terms that forbid automation. */
  manualOnly?: string;
}

const MANUAL_ONLY: Array<[RegExp, string, string]> = [
  [/(^|\.)linkedin\.com$/, 'LinkedIn', 'LinkedIn forbids automated applications; apply on the site'],
  [/(^|\.)myworkdayjobs\.com$|(^|\.)workday\.com$/, 'Workday', 'Workday requires an account per company'],
  [/(^|\.)icims\.com$/, 'iCIMS', 'iCIMS usually requires an account'],
  [/(^|\.)taleo\.net$/, 'Taleo', 'Taleo requires an account'],
  [/successfactors\.(com|eu)$/, 'SuccessFactors', 'SuccessFactors requires an account'],
  [/(^|\.)indeed\.com$/, 'Indeed', 'Indeed forbids automated applications'],
  [/(^|\.)drushim\.co\.il$|(^|\.)alljobs\.co\.il$|(^|\.)jobmaster\.co\.il$/, 'Israeli job board', 'apply on the job board itself'],
  [/(^|\.)ziprecruiter\.com$/, 'ZipRecruiter', 'apply on the job board itself'],
  [/(^|\.)remotive\.com$|(^|\.)jobicy\.com$/, 'Remote job board', "the board has no application form of its own: use Find the company's application page, or apply through the listing"],
];

export function detectPlatform(url: string): Platform {
  let host = '';
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return { name: 'unknown', manualOnly: `not a valid URL: ${url}` };
  }
  for (const [re, name, reason] of MANUAL_ONLY) if (re.test(host)) return { name, manualOnly: reason };
  if (/greenhouse\.io$/.test(host)) return { name: 'Greenhouse' };
  if (/lever\.co$/.test(host)) return { name: 'Lever' };
  if (/ashbyhq\.com$/.test(host)) return { name: 'Ashby' };
  if (/workable\.com$/.test(host)) return { name: 'Workable' };
  if (/comeet\.(com|co)$/.test(host) || /comeet_pos=/.test(url)) return { name: 'Comeet' };
  return { name: 'company site' };
}

/** What says where to apply. */
export type ApplyTarget = Pick<JobRow, 'url' | 'applyUrl' | 'source'> & Partial<Pick<JobRow, 'referralUrl' | 'useReferral'>>;

/**
 * Where the form lives. Lever and Ashby put it on a sub-page; most others embed it in the job page.
 * A job you added yourself is recognized by its link's site. A referral link you chose comes first.
 */
export function resolveApplyUrl(job: ApplyTarget): string {
  if (job.useReferral && job.referralUrl) return job.referralUrl;
  if (job.applyUrl) return job.applyUrl;
  if (job.source === 'manual') {
    const page = URL.parse(job.url);
    if (!page) return job.url;
    const sub = /(^|\.)lever\.co$/.test(page.hostname) ? 'apply' : page.hostname === 'jobs.ashbyhq.com' ? 'application' : null;
    const path = page.pathname.replace(/\/+$/, '');
    // Only from a single job's page (site/company/job), not a careers list.
    if (!sub || path.split('/').filter(Boolean).length !== 2) return job.url;
    page.pathname = `${path}/${sub}`;
    return page.href;
  }
  const url = job.url.replace(/\/+$/, '');
  if (job.source === 'lever' && !/\/apply$/.test(url)) return `${url}/apply`;
  if (job.source === 'ashby' && !/\/application$/.test(url)) return `${url}/application`;
  return job.url;
}

// ---------------------------------------------------------------- profile

export interface Profile {
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  country: string;
  linkedin: string;
  github: string;
  website: string;
  currentCompany: string;
  currentTitle: string;
}

const real = (s: string | undefined) => (s && !/^todo\b/i.test(s.trim()) ? s.trim() : '');

export function buildProfile(cv: MasterCv, answers: AnswersConfig, contact: TailorConfig['contact']): Profile {
  const p = answers.profile;
  const [first = '', ...rest] = real(cv.name).split(/\s+/);
  const locParts = (cv.location ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const current = cv.experience.find((e) => !e.end) ?? cv.experience[0];
  const links = Object.fromEntries(Object.entries(cv.links).map(([k, v]) => [k.toLowerCase(), real(v)]));
  const firstName = p.firstName || first;
  const lastName = p.lastName || rest.filter((w) => !/todo/i.test(w)).join(' ');
  return {
    firstName,
    lastName,
    fullName: [firstName, lastName].filter(Boolean).join(' '),
    email: p.email || real(contact.email),
    phone: p.phone || real(contact.phone),
    city: p.city || locParts[0] || '',
    country: p.country || (locParts.length > 1 ? locParts[locParts.length - 1]! : ''),
    linkedin: p.linkedin || links.linkedin || '',
    github: p.github || links.github || '',
    website: p.website || links.website || links.portfolio || '',
    currentCompany: real(current?.company),
    currentTitle: real(current?.role),
  };
}

// ---------------------------------------------------------------- planning

const TEXTUAL: readonly FieldKind[] = ['text', 'email', 'tel', 'url', 'textarea', 'combobox'];

const PROFILE_RULES: Array<[RegExp, keyof Profile]> = [
  [/\bfirst\s*name\b|given name|שם פרטי|^имя$/i, 'firstName'],
  [/\blast\s*name\b|surname|family name|שם משפחה|фамилия/i, 'lastName'],
  [/^(full\s*)?name$|^your (full )?name$|שם מלא|^שם$|^ф\.?\s*и\.?\s*о/i, 'fullName'],
  [/e-?mail|דוא"?ל|דואר אלקטרוני|אימייל|почта/i, 'email'],
  [/phone|mobile|טלפון|נייד|телефон/i, 'phone'],
  [/linkedin/i, 'linkedin'],
  [/github/i, 'github'],
  [/portfolio|website|personal site|blog/i, 'website'],
  [/current (company|employer|organi[sz]ation)|^company$|^organi[sz]ation$/i, 'currentCompany'],
  [/current (job )?(title|role|position)|^job title$/i, 'currentTitle'],
  [/^(city|location|current location|location \(city\))$|where are you (currently )?(located|based)|city of residence|עיר מגורים|מקום מגורים|^עיר$/i, 'city'],
  [/^country( of residence)?$/i, 'country'],
];

const DEMOGRAPHIC = /gender|sex\b|pronoun|race|ethnic|hispanic|latin[oax]|veteran|disabilit|sexual orientation|transgender|מגדר|מין/i;
const DECLINE_OPTION = /decline|prefer not|don'?t wish|do not wish|not to (say|answer|disclose)|rather not|i don'?t want/i;
const CONSENT = /privacy|consent|agree|terms|gdpr|data processing|acknowledge|מדיניות|הסכמה|מסכים|מסכימה/i;
const RESUME = /resume|r[ée]sum[ée]|\bcv\b|curriculum|קורות חיים|קו"ח|резюме/i;
const COVER = /cover\s*letter|motivation letter|מכתב מקדים|сопроводительн/i;
// An upload that asks for certificates. Not "license" or "diploma": those are usually an ID or a degree.
const CERTIFICATE = /certific|credential|תעוד|הסמכ|сертификат/i;

export interface Documents {
  cvPdf: string | null;
  letterPdf: string | null;
  letterText: string;
  /** The certificates you uploaded, in the order you added them. */
  certificates?: Array<{ file: string; type: CertificateType }>;
}

/** Whether a file input's accept list ("application/pdf,.png", "image/*") takes this type. No list takes anything. */
export function acceptsType(accept: string | undefined, type: CertificateType): boolean {
  if (!accept?.trim()) return true;
  const mime = CERTIFICATE_TYPES[type].mime;
  const exts = type === 'jpg' ? ['.jpg', '.jpeg'] : [CERTIFICATE_TYPES[type].ext];
  return accept
    .toLowerCase()
    .split(',')
    .map((a) => a.trim())
    .some((a) => exts.includes(a) || a === mime || a === `${mime.split('/')[0]}/*` || a === '*/*');
}

/**
 * The certificate files for an upload that asks for them: every one when it takes several files,
 * otherwise the first you added. Only types the field accepts.
 */
export function certificatesFor(f: Pick<FormField, 'accept' | 'multiple'>, certs: NonNullable<Documents['certificates']>): string[] {
  const allowed = certs.filter((c) => acceptsType(f.accept, c.type));
  return (f.multiple ? allowed : allowed.slice(0, 1)).map((c) => c.file);
}

const REFERRAL_QUESTION = /referr(?:ed|er|al)|מי הפנה|הופנית/i;
const HEARD_QUESTION = /how (?:did|have) you (?:first )?(?:hear|heard|find|found|learn)|where did you (?:first )?(?:hear|find|see|learn)|(?:איך|כיצד) (?:שמעת|הגעת|נחשפת)|(?:מאיפה|היכן) שמעת|как вы (?:о нас )?узнали|откуда вы узнали/i;
const REFERRAL_OPTION = /employee referral|referr(?:al|ed)|חבר מביא חבר/i;

/**
 * On an application through a referral link, the questions about how you got there. Your usual answer
 * ("Company careers page") would contradict the link, so it isn't used: the answer names the link, and
 * anything about the referrer (who, how you know them) is left to you. Null for any other question.
 */
function referralAnswer(f: FormField, bankId: string | undefined): PlannedAnswer | null {
  if (!(HEARD_QUESTION.test(f.label) || bankId === 'heard-about')) {
    return REFERRAL_QUESTION.test(f.label) ? answer(f, '', 'none', 'ask-me: you are applying through a referral link, so this is yours to answer') : null;
  }
  const value = f.options.length ? f.options.find((o) => REFERRAL_OPTION.test(o)) : f.kind === 'combobox' ? 'Employee referral' : "An employee's referral link";
  return value ? answer(f, value, 'answer_bank', 'referral link') : answer(f, '', 'none', 'ask-me: no option says you came through a referral link');
}

export interface PlanContext {
  job: Pick<JobRow, 'location' | 'title' | 'company'> & Partial<Pick<JobRow, 'referralUrl' | 'useReferral'>>;
  profile: Profile;
  answers: AnswersConfig;
  documents: Documents;
}

const answer = (f: FormField, value: string, source: PlannedAnswer['source'], detail?: string): PlannedAnswer => ({
  key: f.key,
  label: f.label,
  kind: f.kind,
  required: f.required,
  value,
  source: value ? source : 'none',
  detail,
});

/** Answer-bank entries whose phrases match the question and whose location filter fits the job. */
export function matchAnswerBank(label: string, ctx: PlanContext) {
  return ctx.answers.answers.find(
    (a) =>
      a.match.some((m) => containsKeyword(label, m)) &&
      (a.locations.length === 0 || a.locations.some((l) => containsKeyword(ctx.job.location, l))),
  );
}

/**
 * Everything answerable without a model, in priority order:
 * files → your answer bank → demographics policy → consent policy → profile fields → cover letter text.
 * Fields left with source "none" go to the model (unless detail says "ask-me" or "policy").
 */
export function planDeterministic(fields: FormField[], ctx: PlanContext): PlannedAnswer[] {
  return fields.map((f) => {
    const label = f.label;

    if (f.kind === 'file') {
      if (COVER.test(label)) return answer(f, ctx.documents.letterPdf ?? '', 'document', 'cover letter PDF');
      if (RESUME.test(label) || f.name === 'resume') return answer(f, ctx.documents.cvPdf ?? '', 'document', 'CV PDF');
      // Certificates go only where the form asks for them; a form without such a field never gets them.
      if (CERTIFICATE.test(label) || CERTIFICATE.test(f.name)) {
        const files = certificatesFor(f, ctx.documents.certificates ?? []);
        const detail = files.length ? `${files.length} certificate(s)` : ctx.documents.certificates?.length ? 'no certificate of a type this field accepts' : 'no certificates uploaded';
        return answer(f, files.join('\n'), 'document', detail);
      }
      if (/attach/i.test(label)) return answer(f, ctx.documents.cvPdf ?? '', 'document', 'CV PDF');
      return answer(f, '', 'none', 'policy: unknown file upload');
    }

    const bank = matchAnswerBank(label, ctx);
    const referral = ctx.job.useReferral && ctx.job.referralUrl ? referralAnswer(f, bank?.id) : null;
    if (referral) return referral;
    if (bank) {
      return bank.answer.trim()
        ? answer(f, bank.answer.trim(), 'answer_bank', bank.id)
        : answer(f, '', 'none', `ask-me: answer bank "${bank.id}" says to ask you`);
    }

    if (DEMOGRAPHIC.test(label)) {
      if (ctx.answers.demographics === 'decline' && f.options.length) {
        const i = f.options.findIndex((o) => DECLINE_OPTION.test(o));
        if (i >= 0) return answer(f, f.options[i]!, 'demographics', 'declined to self-identify');
      }
      return answer(f, '', 'none', 'policy: demographic question left blank');
    }

    if (f.kind === 'checkbox' && f.options.length === 0 && CONSENT.test(label)) {
      return ctx.answers.consentToPrivacyPolicies
        ? answer(f, 'true', 'consent', 'consentToPrivacyPolicies')
        : answer(f, '', 'none', 'policy: consent is yours to give (consentToPrivacyPolicies is off)');
    }

    if (TEXTUAL.includes(f.kind) || f.kind === 'number') {
      for (const [re, key] of PROFILE_RULES) {
        if (re.test(label)) {
          let value = ctx.profile[key];
          // A city autocomplete lists namesakes worldwide; the country picks the right one.
          if (key === 'city' && f.kind === 'combobox' && value && ctx.profile.country && !containsKeyword(value, ctx.profile.country)) {
            value = `${value}, ${ctx.profile.country}`;
          }
          return value ? answer(f, value, 'profile', key) : answer(f, '', 'none', `profile.${key} is empty`);
        }
      }
      if (f.kind === 'textarea' && COVER.test(label)) return answer(f, ctx.documents.letterText, 'document', 'cover letter text');
    }

    return answer(f, '', 'none');
  });
}

/** Unanswered fields the model may try. Policy decisions and "ask me" answers are never sent. */
export function forModel(plan: PlannedAnswer[]): PlannedAnswer[] {
  return plan.filter((p) => p.source === 'none' && !/^(ask-me|policy)/.test(p.detail ?? '') && p.kind !== 'file');
}
