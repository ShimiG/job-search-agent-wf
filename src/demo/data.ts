import type { Draft } from '../tailor/schema.ts';
import type { NormalizedJob, ScoreResult } from '../types.ts';

/*
 * The demo's made-up world: one fictional candidate (Dana Levi, the eval CV in evals/cv.json),
 * fictional companies, and the results Claude would have produced for them, written by hand.
 * Every company and link is invented; links point at example.com.
 */

export type DemoStage = 'filtered' | 'low' | 'shortlist' | 'ready' | 'manual' | 'sent' | 'reserve';

export interface DemoReply {
  daysAfter: number;
  kind: 'confirmation' | 'viewed' | 'rejection' | 'assessment' | 'interview' | 'offer';
  subject: string;
  summary: string;
  action: string;
}

export interface DemoJob {
  key: string;
  stage: DemoStage;
  /** Days ago it was posted (and, for sent jobs, roughly when it was applied to). */
  age: number;
  job: Omit<NormalizedJob, 'externalId' | 'url' | 'postedAt' | 'descriptionIsPartial'> & { descriptionIsPartial?: boolean };
  score?: ScoreResult;
  filterReason?: string;
  replies?: DemoReply[];
  /** An employee's referral link for it, offered on the card. */
  referral?: boolean;
}

const posting = (intro: string, does: string[], needs: string[], nice: string[] = []) =>
  [
    intro,
    '',
    "What you'll do:",
    ...does.map((d) => `- ${d}`),
    '',
    "What we're looking for:",
    ...needs.map((n) => `- ${n}`),
    ...(nice.length ? ['', 'Nice to have:', ...nice.map((n) => `- ${n}`)] : []),
  ].join('\n');

export const DEMO_JOBS: DemoJob[] = [
  // ---------------------------------------------------------------- shortlist: scored, waiting for a pick
  {
    key: 'fernhill',
    stage: 'shortlist',
    age: 1,
    job: {
      source: 'greenhouse', company: 'Fernhill Labs', title: 'AI Automation Engineer', location: 'Tel Aviv, Israel', workplaceType: 'hybrid',
      description: posting(
        'Fernhill Labs builds workflow software for clinics. Our automation team connects LLM agents to the systems clinics already run.',
        ['Build LLM-powered agents that answer patient questions from a knowledge base', 'Integrate with scheduling systems over REST and SOAP', 'Debug agents in production and improve retrieval quality'],
        ['3+ years building automations or integrations', 'Strong JavaScript or TypeScript', 'Hands-on experience with LLM APIs'],
        ['Healthcare experience', 'WhatsApp Business messaging'],
      ),
    },
    score: {
      score: 88, verdict: 'strong', seniorityFit: 'fit',
      matchReasons: ['Builds LLM-powered support agents grounded in a knowledge base today', 'Five years of healthcare automation, including booking flows over SOAP and REST', 'Owns WhatsApp automation, a listed nice-to-have'],
      gaps: ['No production Python, which the team uses for some services'],
      dealbreakers: [],
      summary: 'Close to the work Dana does now: LLM agents for healthcare, booking integrations and production debugging.',
    },
  },
  {
    key: 'quillstone',
    stage: 'shortlist',
    age: 2,
    job: {
      source: 'lever', company: 'Quillstone', title: 'Integrations Developer (Node.js)', location: 'Remote, Israel', workplaceType: 'remote',
      description: posting(
        'Quillstone is a document platform used by legal teams. We need a developer to own our partner integrations.',
        ['Build and maintain REST and webhook integrations with partner systems', 'Write TypeScript services on Node.js', 'Support customers when an integration misbehaves'],
        ['Professional experience with Node.js and TypeScript', 'Experience with REST APIs, JSON and webhooks', 'Clear written communication'],
        ['SQL', 'Experience in a support role'],
      ),
    },
    score: {
      score: 81, verdict: 'good', seniorityFit: 'fit',
      matchReasons: ['REST, JSON and webhooks are all in daily use', 'Node.js and TypeScript side projects', 'Support background helps with the customer-facing part'],
      gaps: ['Node.js experience is mostly from side projects rather than the main job'],
      dealbreakers: [],
      summary: 'A good integrations fit; the Node.js depth is the question an interviewer would probe.',
    },
  },
  {
    key: 'harborlight',
    stage: 'shortlist',
    age: 3,
    job: {
      source: 'ashby', company: 'Harborlight Health', title: 'Conversational AI Developer', location: 'Haifa, Israel', workplaceType: 'hybrid',
      description: posting(
        'Harborlight Health runs a patient messaging service in Hebrew and English.',
        ['Design and build conversation flows for patient messaging', 'Add LLM steps to existing scripted bots', 'Audit large bot scripts for routing problems'],
        ['Experience building chatbots or conversation flows', 'Hebrew and English', 'JavaScript'],
        ['Health screening or intake flows'],
      ),
    },
    score: {
      score: 76, verdict: 'good', seniorityFit: 'fit',
      matchReasons: ['Built Hebrew-language health screening flows', 'Audited bot scripts with over 2,000 nodes', 'Adds LLM agents to scripted flows today'],
      gaps: ['Haifa is a long commute from Ramat Gan for a hybrid role'],
      dealbreakers: [],
      summary: 'The work matches well; the location is the main drawback.',
    },
  },
  {
    key: 'copperleaf',
    stage: 'shortlist',
    age: 5,
    job: {
      source: 'workable', company: 'Copperleaf Logistics', title: 'Solutions Engineer, Automation', location: 'Petah Tikva, Israel', workplaceType: 'onsite',
      description: posting(
        'Copperleaf builds route planning for delivery fleets. Solutions engineers set up customers and automate their onboarding.',
        ['Run technical onboarding for new customers', 'Script data imports and integrations', 'Work with sales on technical questions'],
        ['2+ years in a technical customer-facing role', 'Scripting in JavaScript or Python', 'Comfortable presenting to customers'],
      ),
    },
    score: {
      score: 67, verdict: 'stretch', seniorityFit: 'fit',
      matchReasons: ['Customer-facing support experience at Brightline Telecom', 'Writes scripts against REST APIs'],
      gaps: ['No pre-sales or onboarding experience', 'Logistics domain is new'],
      dealbreakers: [],
      summary: 'Possible, but the role leans towards pre-sales more than building.',
    },
  },

  // ---------------------------------------------------------------- below the cutoff
  {
    key: 'graniteworks', stage: 'low', age: 4,
    job: { source: 'greenhouse', company: 'Graniteworks Cloud', title: 'Senior Platform Engineer (Kubernetes)', location: 'Tel Aviv, Israel', workplaceType: 'hybrid',
      description: posting('Graniteworks runs a managed Kubernetes platform.', ['Operate multi-region Kubernetes clusters', 'Own Terraform modules'], ['6+ years of infrastructure work', 'Deep Kubernetes and Terraform'], []) },
    score: { score: 24, verdict: 'poor', seniorityFit: 'over', matchReasons: ['Some scripting experience'], gaps: ['No Kubernetes or Terraform', 'Asks for 6+ years of infrastructure work'], dealbreakers: ['Core requirement (Kubernetes operations) is absent from the CV'], summary: 'An infrastructure role; the CV has none of its core skills.' },
  },
  {
    key: 'saltmarsh', stage: 'low', age: 6,
    job: { source: 'lever', company: 'Saltmarsh Analytics', title: 'Data Scientist', location: 'Ramat Gan, Israel', workplaceType: 'hybrid',
      description: posting('Saltmarsh builds demand forecasting models.', ['Build forecasting models', 'Run experiments'], ['MSc in statistics or similar', 'Python, pandas, scikit-learn'], []) },
    score: { score: 38, verdict: 'poor', seniorityFit: 'unclear', matchReasons: ['SQL', 'Works with LLMs'], gaps: ['No statistics or modelling background', 'No Python'], dealbreakers: [], summary: 'Different discipline: modelling and statistics rather than automation.' },
  },
  {
    key: 'brassbell', stage: 'low', age: 8,
    job: { source: 'ashby', company: 'Brassbell', title: 'Frontend Engineer (Vue)', location: 'Remote, Israel', workplaceType: 'remote',
      description: posting('Brassbell makes booking software for gyms.', ['Build our Vue front end'], ['3+ years of Vue', 'CSS architecture'], []) },
    score: { score: 52, verdict: 'stretch', seniorityFit: 'fit', matchReasons: ['React side projects', 'Booking-flow domain knowledge'], gaps: ['No Vue', 'Front-end work is only in side projects'], dealbreakers: [], summary: 'Booking domain fits, but this is a front-end role in a framework not on the CV.' },
  },

  // ---------------------------------------------------------------- filtered out by rules, never scored
  {
    key: 'oakline', stage: 'filtered', age: 2, filterReason: 'title has an excluded seniority word: "head of"',
    job: { source: 'greenhouse', company: 'Oakline', title: 'Head of Automation', location: 'Tel Aviv, Israel', workplaceType: 'hybrid', description: 'Lead our automation group.' },
  },
  {
    key: 'pebble', stage: 'filtered', age: 3, filterReason: 'title has an excluded word: "sales"',
    job: { source: 'workable', company: 'Pebble & Co', title: 'Sales Engineer', location: 'Herzliya, Israel', workplaceType: 'onsite', description: 'Support our sales team with demos.' },
  },
  {
    key: 'northpine', stage: 'filtered', age: 4, filterReason: 'remote, but only for: "us only"',
    job: { source: 'remotive', company: 'Northpine', title: 'Integration Engineer', location: 'Remote (US only)', workplaceType: 'remote', description: 'Remote role open to US residents only.' },
  },

  // ---------------------------------------------------------------- tailored, waiting for approval
  {
    key: 'brindle',
    stage: 'ready',
    age: 2,
    job: {
      source: 'greenhouse', company: 'Brindle Analytics', title: 'LLM Support Agent Developer', location: 'Tel Aviv, Israel', workplaceType: 'hybrid',
      description: posting(
        'Brindle Analytics sells customer support software. Our agents team builds the LLM agents that answer customers.',
        ['Build LLM support agents grounded in customer knowledge bases', 'Find and fix retrieval failures', 'Write automated tests for agent behaviour'],
        ['Experience shipping LLM-powered features to production', 'TypeScript or JavaScript', 'Prompt engineering'],
        ['Claude API', 'Structured outputs'],
      ),
    },
    score: {
      score: 90, verdict: 'strong', seniorityFit: 'fit',
      matchReasons: ['Develops LLM-powered support agents grounded in a knowledge base', 'Has diagnosed retrieval failures in production', 'Ticket Router uses the Claude API with structured outputs'],
      gaps: [], dealbreakers: [],
      summary: 'Almost a description of Dana\'s current work.',
    },
  },
  {
    key: 'nimbusly',
    stage: 'ready',
    age: 3,
    job: {
      source: 'lever', company: 'Nimbusly', title: 'Automation Developer, WhatsApp', location: 'Ramat Gan, Israel', workplaceType: 'hybrid',
      description: posting(
        'Nimbusly runs WhatsApp customer service for retailers.',
        ['Build WhatsApp automation flows for retail customers', 'Integrate flows with order systems over REST', 'Lead technical work with a customer\'s team'],
        ['WhatsApp Business experience', 'JavaScript', 'REST APIs and webhooks'],
        ['Team leadership'],
      ),
    },
    score: {
      score: 84, verdict: 'strong', seniorityFit: 'fit',
      matchReasons: ['Four years as the sole developer of WhatsApp automation for a large account', 'REST and webhook integrations'],
      gaps: ['No team leadership on the CV'],
      dealbreakers: [],
      summary: 'Strong on WhatsApp automation; leadership is the gap.',
    },
  },

  // ---------------------------------------------------------------- handed to you: the Submitter doesn't apply on Workday
  {
    key: 'meridian',
    stage: 'manual',
    age: 4,
    job: {
      source: 'workday', company: 'Meridian Insurance', title: 'Automation Developer', location: 'Tel Aviv, Israel', workplaceType: 'hybrid',
      description: posting(
        'Meridian\'s digital team automates claims handling.',
        ['Build automations for claims processing', 'Integrate with core systems over SOAP and REST'],
        ['JavaScript', 'SOAP and REST integrations', 'Attention to detail in regulated environments'],
      ),
    },
    score: {
      score: 78, verdict: 'good', seniorityFit: 'fit',
      matchReasons: ['SOAP and REST integrations in a regulated (healthcare) setting', 'Works within strict platform constraints'],
      gaps: ['Insurance domain is new'], dealbreakers: [],
      summary: 'Good technical fit; the application is on Workday, so you send it yourself.',
    },
  },

  // ---------------------------------------------------------------- sent, with replies the Archiver filed
  {
    key: 'orchard',
    stage: 'sent',
    age: 18,
    job: {
      source: 'greenhouse', company: 'Orchard Systems', title: 'Support Automation Engineer', location: 'Tel Aviv, Israel', workplaceType: 'hybrid',
      description: posting('Orchard Systems builds IT service desk software.', ['Automate support workflows', 'Build integrations with customer tools'], ['Support background', 'JavaScript', 'REST APIs'], ['LLM experience']),
    },
    score: { score: 86, verdict: 'strong', seniorityFit: 'fit', matchReasons: ['Support background plus automation work', 'REST integrations', 'LLM support agents'], gaps: [], dealbreakers: [], summary: 'Support plus automation, exactly the mix asked for.' },
    replies: [
      { daysAfter: 0, kind: 'confirmation', subject: 'We received your application', summary: 'Automatic confirmation that the application arrived.', action: '' },
      { daysAfter: 4, kind: 'assessment', subject: 'Next step: a short take-home task', summary: 'Asks for a 2-hour take-home: automate a ticket-routing rule set.', action: 'Complete the take-home within 5 days' },
      { daysAfter: 11, kind: 'interview', subject: 'Interview with the automation team', summary: 'Invites Dana to a 45-minute technical interview and offers three time slots.', action: 'Pick an interview slot' },
    ],
  },
  {
    key: 'tidewater',
    stage: 'sent',
    age: 9,
    job: {
      source: 'ashby', company: 'Tidewater Software', title: 'Integration Engineer', location: 'Remote, Israel', workplaceType: 'remote',
      description: posting('Tidewater builds payroll software.', ['Build integrations with HR systems'], ['REST, JSON and XML', 'JavaScript or TypeScript'], ['SOAP']),
    },
    score: { score: 80, verdict: 'good', seniorityFit: 'fit', matchReasons: ['REST, JSON, XML and SOAP are all on the CV'], gaps: ['Payroll domain is new'], dealbreakers: [], summary: 'Solid integrations match.' },
    replies: [
      { daysAfter: 0, kind: 'confirmation', subject: 'Thanks for applying to Tidewater', summary: 'Automatic confirmation.', action: '' },
      { daysAfter: 3, kind: 'viewed', subject: 'Your application was viewed', summary: 'The hiring team opened the application.', action: '' },
    ],
  },
  {
    key: 'kestrel',
    stage: 'sent',
    age: 22,
    job: {
      source: 'lever', company: 'Kestrel Pay', title: 'Backend Developer', location: 'Tel Aviv, Israel', workplaceType: 'onsite',
      description: posting('Kestrel Pay processes payments for small businesses.', ['Build backend services'], ['Node.js', 'SQL', 'Payments experience'], []),
    },
    score: { score: 70, verdict: 'stretch', seniorityFit: 'fit', matchReasons: ['Node.js and SQL'], gaps: ['No payments experience', 'Backend work is mostly from side projects'], dealbreakers: [], summary: 'Possible, but the backend depth is thin.' },
    replies: [
      { daysAfter: 0, kind: 'confirmation', subject: 'Application received', summary: 'Automatic confirmation.', action: '' },
      { daysAfter: 8, kind: 'rejection', subject: 'Your application to Kestrel Pay', summary: 'Kestrel Pay is moving forward with candidates who have payments experience.', action: '' },
    ],
  },
  {
    key: 'lumen',
    stage: 'sent',
    age: 4,
    job: {
      source: 'greenhouse', company: 'Lumen & Pike', title: 'AI Agent Developer', location: 'Herzliya, Israel', workplaceType: 'hybrid',
      description: posting('Lumen & Pike builds AI assistants for travel agencies.', ['Build LLM agents that handle booking changes', 'Integrate with booking systems'], ['LLM API experience', 'JavaScript or TypeScript', 'Booking or scheduling systems'], []),
    },
    score: { score: 85, verdict: 'strong', seniorityFit: 'fit', matchReasons: ['LLM agents in production', 'Built appointment-booking flows'], gaps: ['Travel domain is new'], dealbreakers: [], summary: 'LLM agents plus booking flows: a strong match.' },
    replies: [{ daysAfter: 0, kind: 'confirmation', subject: 'Thank you for your application', summary: 'Automatic confirmation.', action: '' }],
  },

  // ---------------------------------------------------------------- what "Run Scout" finds in the demo
  {
    key: 'wrenfield', stage: 'reserve', age: 0,
    job: { source: 'greenhouse', company: 'Wrenfield', title: 'Automation Engineer, Customer Support', location: 'Tel Aviv, Israel', workplaceType: 'hybrid',
      description: posting('Wrenfield makes help desk software for schools.', ['Automate support workflows with LLMs', 'Build integrations with school systems'], ['JavaScript', 'LLM APIs', 'REST'], ['Support background']) },
    score: { score: 83, verdict: 'strong', seniorityFit: 'fit', matchReasons: ['LLM-powered support agents', 'Support background at Brightline Telecom'], gaps: ['Education domain is new'], dealbreakers: [], summary: 'Support automation with LLMs: a strong match.' },
  },
  {
    key: 'marlow', stage: 'reserve', age: 0, referral: true,
    job: { source: 'comeet', company: 'Marlow Digital', title: 'Full Stack Developer (React, Node.js)', location: 'Givatayim, Israel', workplaceType: 'hybrid',
      description: posting('Marlow Digital builds e-commerce sites.', ['Build React front ends and Node.js APIs'], ['React', 'Node.js', 'SQL'], []) },
    score: { score: 69, verdict: 'stretch', seniorityFit: 'fit', matchReasons: ['React, Node.js and SQLite side projects'], gaps: ['Full-stack work is only from side projects'], dealbreakers: [], summary: 'The stack matches; the experience comes from side projects.' },
  },
  {
    key: 'tallow', stage: 'reserve', age: 0,
    job: { source: 'smartrecruiters', company: 'Tallow Robotics', title: 'Firmware Engineer', location: 'Rehovot, Israel', workplaceType: 'onsite',
      description: posting('Tallow builds warehouse robots.', ['Write embedded C'], ['C', 'RTOS'], []) },
    filterReason: 'title has an excluded word: "firmware"',
  },
];

// ---------------------------------------------------------------- what the Tailor "writes"

/** Bullets copied from the CV unless reworded here. Sources are the CV's highlight ids. */
interface DraftSpec {
  headline: string;
  summary: { text: string; sources: string[] };
  skills: string[];
  acme: string[];
  brightline: string[];
  projects: string[];
  /** Highlight id -> reworded text. */
  reword?: Record<string, string>;
  /** Extra bullets that overstate the CV, so the demo shows the fact-check catching them. */
  embellish?: Array<{ source: string; text: string }>;
  letter: { greeting: string; paragraphs: Array<{ text: string; sources: string[] }>; closing: string };
  emphasized: string[];
  notMet: string[];
  keywords: Draft['keywords'];
}

const kw = (term: string, required: boolean, evidence: string[]) => ({ term, cvTerm: term, required, evidence });

export const DRAFTS: Record<string, DraftSpec> = {
  brindle: {
    headline: 'Automation & AI Agent Developer',
    summary: { text: 'Automation and AI agent developer who builds LLM-powered support agents grounded in a knowledge base and diagnoses their retrieval failures in production.', sources: ['acme-llm-agents'] },
    skills: ['LLM-powered support agents', 'Knowledge-base grounding', 'Prompt engineering', 'Claude API', 'TypeScript', 'JavaScript', 'Node.js', 'REST APIs'],
    acme: ['acme-llm-agents', 'acme-northwind-owner', 'acme-audit', 'acme-booking'],
    brightline: ['brightline-tickets', 'brightline-scripts'],
    projects: ['ticket-router-pipeline', 'ticket-router-tests'],
    reword: { 'acme-llm-agents': 'Developed LLM-powered support agents grounded in a knowledge base, and diagnosed their retrieval failures in production' },
    letter: {
      greeting: 'Dear Brindle Analytics team,',
      paragraphs: [
        { text: 'Your agents team builds LLM support agents that answer from a customer\'s knowledge base. That is the work I do now at Acme Health.', sources: ['acme-llm-agents'] },
        { text: 'I develop LLM-powered support agents grounded in a knowledge base, and when they answer badly I trace the retrieval failure in production. Before that I audited bot scripts with over 2,000 nodes for duplicate intents and routing bugs, which taught me to test behaviour rather than trust it.', sources: ['acme-llm-agents', 'acme-audit'] },
        { text: 'On my own time I built Ticket Router, a triage service that classifies tickets with the Claude API using structured outputs, with its routing rules covered by 60 automated tests.', sources: ['ticket-router-pipeline', 'ticket-router-tests'] },
      ],
      closing: 'I would be glad to show you how I debug an agent that answers from the wrong source.',
    },
    emphasized: ['LLM support agents and retrieval debugging first: the core of the role', 'Ticket Router for Claude API and structured outputs'],
    notMet: [],
    keywords: [kw('LLM', true, ['acme-llm-agents']), kw('knowledge base', true, ['acme-llm-agents']), kw('retrieval', true, ['acme-llm-agents']), kw('TypeScript', true, []), kw('Prompt engineering', true, []), kw('Claude API', false, ['ticket-router-pipeline']), kw('structured outputs', false, ['ticket-router-pipeline']), kw('automated tests', false, ['ticket-router-tests'])],
  },
  nimbusly: {
    headline: 'WhatsApp Automation & Integrations Developer',
    summary: { text: 'Automation developer who has owned WhatsApp automation for the largest account at Acme Health for 4 years, building flows on top of SOAP and REST integrations.', sources: ['acme-northwind-owner', 'acme-booking'] },
    skills: ['WhatsApp Business messaging', 'JavaScript', 'REST APIs', 'Webhooks', 'JSON', 'SOAP', 'TypeScript', 'Node.js'],
    acme: ['acme-northwind-owner', 'acme-booking', 'acme-audit', 'acme-es5'],
    brightline: ['brightline-scripts', 'brightline-tickets'],
    projects: ['ticket-router-pipeline'],
    // The fact-check finds this one overstated: the CV says "sole developer", not a team lead.
    embellish: [{ source: 'acme-northwind-owner', text: 'Led a team of 3 developers building WhatsApp automation for Northwind Clinics, the company\'s largest account, for 4 years' }],
    letter: {
      greeting: 'Dear Nimbusly team,',
      paragraphs: [
        { text: 'You build WhatsApp customer service for retailers. For the last 4 years I have been the sole developer of WhatsApp automation for Northwind Clinics, Acme Health\'s largest account.', sources: ['acme-northwind-owner'] },
        { text: 'Most of that work is integration: appointment-booking flows with date and time slot pagination on top of SOAP and REST services, written within strict platform constraints.', sources: ['acme-booking', 'acme-es5'] },
        { text: 'Retail orders are new to me, but the pattern is the same: a conversation that has to stay in step with another system.', sources: ['acme-booking'] },
      ],
      closing: 'I would welcome the chance to talk about the flows you are planning next.',
    },
    emphasized: ['Four years of WhatsApp automation for one large account', 'Booking flows over SOAP and REST as integration evidence'],
    notMet: ['Team leadership'],
    keywords: [kw('WhatsApp', true, ['acme-northwind-owner']), kw('JavaScript', true, ['acme-es5', 'brightline-scripts']), kw('REST', true, ['acme-booking', 'brightline-scripts']), kw('webhooks', true, []), kw('order systems', false, []), kw('Team leadership', false, [])],
  },
};

/** A plainer draft for jobs without one of their own: the sent and handed-over applications. */
export function genericDraft(company: string, title: string): DraftSpec {
  return {
    headline: 'Automation & AI Agent Developer',
    summary: { text: 'Automation and AI agent developer with 5 years at Acme Health, owning WhatsApp automation for its largest account and building LLM-powered support agents.', sources: ['acme-northwind-owner', 'acme-llm-agents'] },
    skills: ['JavaScript', 'TypeScript', 'REST APIs', 'SOAP', 'JSON', 'Webhooks', 'LLM-powered support agents', 'Node.js', 'SQL'],
    acme: ['acme-northwind-owner', 'acme-booking', 'acme-llm-agents', 'acme-audit'],
    brightline: ['brightline-scripts', 'brightline-tickets'],
    projects: ['ticket-router-pipeline', 'ticket-router-tests'],
    letter: {
      greeting: `Dear ${company} team,`,
      paragraphs: [
        { text: `I am applying for the ${title} role. At Acme Health I am the sole developer of WhatsApp automation for Northwind Clinics, the company's largest account.`, sources: ['acme-northwind-owner'] },
        { text: 'I build appointment-booking flows on top of SOAP and REST integrations, and LLM-powered support agents grounded in a knowledge base.', sources: ['acme-booking', 'acme-llm-agents'] },
      ],
      closing: 'I would be glad to talk about how this experience fits your team.',
    },
    emphasized: ['Integrations and automation experience'],
    notMet: [],
    keywords: [kw('JavaScript', true, ['acme-es5', 'brightline-scripts']), kw('REST', true, ['acme-booking']), kw('integrations', true, ['acme-booking'])],
  };
}

export function buildDraft(spec: DraftSpec, cvText: (id: string) => string): Draft {
  const bullets = (ids: string[]) => ids.map((id) => ({ source: id, text: spec.reword?.[id] ?? cvText(id) }));
  const acme = bullets(spec.acme);
  for (const e of spec.embellish ?? []) {
    const at = acme.findIndex((b) => b.source === e.source);
    if (at >= 0) acme[at] = e;
  }
  const projects: Draft['projects'] = [];
  for (const id of spec.projects) {
    const project = id.startsWith('ticket-router') ? 'ticket-router' : 'photo-sorter';
    const p = projects.find((x) => x.id === project) ?? projects[projects.push({ id: project, bullets: [] }) - 1]!;
    p.bullets.push({ source: id, text: cvText(id) });
  }
  return {
    headline: spec.headline,
    summary: spec.summary,
    skills: spec.skills,
    experience: [
      { id: 'acme', bullets: acme },
      { id: 'brightline', bullets: bullets(spec.brightline) },
    ],
    projects,
    certifications: [],
    coverLetter: spec.letter,
    notes: { emphasized: spec.emphasized, requirementsNotMet: spec.notMet },
    keywords: spec.keywords,
  };
}

/** Claims the demo's fact-checker rejects: anything the CV doesn't back. */
export const UNSUPPORTED = [{ phrase: 'Led a team', problem: 'the CV says Dana was the sole developer, not that they led a team' }];
