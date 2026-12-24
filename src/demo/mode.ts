import path from 'node:path';

/*
 * Demo mode: the review page as a public, hands-on demo with fictional data.
 *
 * It exists so the project can be hosted for people to try (recruiters, interviewers) without the
 * real app's powers. Each visitor gets a private copy of a fictional job search and can run the whole
 * flow, but the agents replay pre-written results: nothing calls Claude, opens a browser, reads a
 * mailbox or sends an application, and no Claude key is ever loaded.
 */

export const DEMO = process.env.DEMO_MODE === 'true';

export const DEMO_BLOCKED =
  "Not available in the demo: this step uses your own files, Claude or another website. Run the project on your own computer to use it.";

/**
 * What a demo visitor can do. Each acts only on the visitor's own copy of the data (see
 * sessions.ts), and the agents behind them are the demo stand-ins (see agents.ts). Anything that
 * would read a file from the visitor, call Claude for real or reach another site is left out.
 */
export const DEMO_ACTIONS: ReadonlySet<string> = new Set([
  'run', 'pick', 'dismiss', 'remove', 'approve', 'reject', 'redo', 'retry', 'markApplied', 'referral',
  'setStage', 'archiveApplication', 'restore', 'archive', 'settings', 'shortlistCutoff',
]);

/**
 * Points config/ and data/ at the demo's seed folder, so the demo server can never read or overwrite
 * your real CV, settings and job database, whatever .env says. (Visitors' requests use their own
 * copies; see sessions.ts.)
 */
export function useDemoPaths(root = process.cwd()): void {
  const dir = path.resolve(root, process.env.DEMO_DIR ?? '.demo', 'seed');
  process.env.SCOUT_CONFIG_DIR = path.join(dir, 'config');
  process.env.SCOUT_DATA_DIR = path.join(dir, 'data');
  delete process.env.SCOUT_DB_PATH;
  // A key here would let a demo bug spend money; demo mode never needs one.
  delete process.env.ANTHROPIC_API_KEY;
  delete process.env.IMAP_PASSWORD;
}

/** The notice shown at the top of the page in demo mode. */
export const DEMO_BANNER = `<div class="demo-banner" role="note"><strong>Live demo with fictional data.</strong> Try the whole flow: pick jobs, approve applications, check for replies. The AI steps replay pre-written results, nothing is really sent, and your changes are seen only by you. <a href="https://github.com/ShimiG/job-search-agent-wf" target="_blank" rel="noopener">Source code and setup</a></div>`;

export const DEMO_STYLE = `.demo-banner { background: #fff4d6; color: #4a3a00; border-bottom: 1px solid #e8d48a; padding: 10px 16px; font-size: 14px; text-align: center; }
.demo-banner a { color: inherit; text-decoration: underline; }
@media (prefers-color-scheme: dark) { .demo-banner { background: #3a3100; color: #ffe9a8; border-color: #5a4c00; } }`;

/** The page with the demo notice in it. */
export function demoPage(page: string): string {
  return page.replace('</style>', `${DEMO_STYLE}\n</style>`).replace('<body>', `<body>\n${DEMO_BANNER}`);
}
