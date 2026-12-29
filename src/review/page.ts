// The coordinator page, served by server.ts. Client script is plain JS in a string: no build step.
// No template literals in the client code: this whole page is one String.raw template. Its only
// substitutions are the design tokens in the stylesheet (src/design/tokens.ts).
import { cssVariables, DIALOG_SHADOW, FONTS } from '../design/tokens.ts';
import { REJECT_REASONS } from '../pipeline/rejections.ts';

export const PAGE = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Job Search Run</title>
<style>
  :root { ${cssVariables('light')} }
  @media (prefers-color-scheme: dark) {
    :root { ${cssVariables('dark')} }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--text); font: 15px/1.5 ${FONTS.sans}; -webkit-font-smoothing: antialiased; }
  main { max-width: 940px; margin: 0 auto; padding: 28px 16px 140px; }
  :focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  a { color: inherit; }

  /* Header: the title and the run controls on one line, what's happening and the Submitter mode under them. */
  header.top { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px 16px; align-items: center; margin-bottom: 18px; }
  h1 { font-size: 24px; font-weight: 650; letter-spacing: -0.015em; line-height: 1.2; margin: 0; }
  .top-actions { display: flex; gap: 8px; align-items: center; justify-content: flex-end; flex-wrap: wrap; }
  .mode { display: inline-flex; align-items: center; gap: 8px; justify-self: end; max-width: 100%; min-width: 0; }
  .mode select { min-width: 0; flex: 1; }
  .spacer { flex: 1; }
  select, textarea { font: inherit; color: var(--text); background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 7px 10px; max-width: 100%; }
  .mode select { background: var(--low-bg); border-color: transparent; font-size: 14px; padding: 6px 10px; }
  textarea { width: 100%; min-height: 72px; resize: vertical; margin-top: 10px; line-height: 1.45; }
  .status { margin: 0; color: var(--muted); font-size: 14px; display: flex; flex-wrap: wrap; gap: 6px 16px; align-items: center; min-width: 0; }
  .status strong { color: var(--text); font-weight: 600; }
  .progress { height: 4px; background: var(--low-bg); border-radius: 99px; overflow: hidden; width: 140px; display: inline-block; vertical-align: middle; margin-left: 4px; }
  .progress > span { display: block; height: 100%; background: var(--accent); border-radius: 99px; transition: width .4s ease; }

  /* Tabs: plain words; the open one gets a short rounded underline. Counts stay quiet unless they need you. */
  .tabs { display: flex; gap: 2px 6px; box-shadow: inset 0 -1px 0 var(--line); margin-bottom: 16px; overflow-x: auto; scrollbar-width: none; }
  .tabs::-webkit-scrollbar { display: none; }
  .tabs button { position: relative; border: 0; background: none; color: var(--muted); padding: 10px 8px 12px; font: inherit; font-size: 14px; font-weight: 500; cursor: pointer; border-radius: 8px 8px 0 0; white-space: nowrap; flex: none; }
  .tabs button:hover { color: var(--text); }
  .tabs button[aria-selected=true] { color: var(--text); font-weight: 650; }
  .tabs button[aria-selected=true]::after { content: ""; position: absolute; left: 8px; right: 8px; bottom: 0; height: 3px; border-radius: 3px 3px 0 0; background: var(--accent); }
  .tabs .n { display: inline-block; min-width: 18px; margin-left: 6px; color: var(--muted); font-size: 12px; font-weight: 500; font-variant-numeric: tabular-nums; text-align: center; }
  .tabs .n.hot { padding: 0 6px; border-radius: 99px; background: var(--accent); color: var(--accent-text); font-weight: 650; }

  .toolbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 14px; color: var(--muted); font-size: 14px; }
  .toolbar:empty { display: none; }
  #lastScout { margin: 0 0 10px; }
  #lastScout:empty { display: none; }
  .seg { display: inline-flex; gap: 2px; padding: 3px; border-radius: 10px; background: var(--low-bg); }
  .seg button { border: 0; background: none; color: var(--muted); padding: 5px 12px; border-radius: 8px; font: inherit; font-size: 13px; font-weight: 500; cursor: pointer; }
  .seg button:hover { color: var(--text); }
  .seg button[aria-pressed=true] { background: var(--card); color: var(--text); font-weight: 600; box-shadow: var(--shadow-raised); }
  .sort { display: inline-flex; gap: 8px; align-items: center; }
  label.all { display: inline-flex; gap: 8px; align-items: center; cursor: pointer; }
  input[type=checkbox] { accent-color: var(--accent); }

  /* The list is one sheet, rows split by hairlines: a queue to work down, not a wall of boxes. */
  #list:has(> .card) { background: var(--card); border-radius: 16px; box-shadow: var(--shadow); overflow: hidden; }
  #list > .note { margin: 0 0 12px; }
  .card { --surface: var(--card); display: grid; grid-template-columns: 24px 44px 1fr; gap: 0 16px; background: var(--surface); padding: 18px 20px; }
  .card + .card { border-top: 1px solid var(--line); }
  .card.selected { --surface: var(--sel); }
  .card input[type=checkbox] { width: 18px; height: 18px; margin: 12px 0 0; cursor: pointer; }

  /* The score: a ring that fills to the score, in its tier's colour. */
  .score { --p: 0; --tier: var(--low); --tier-bg: var(--low-bg); align-self: start; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center;
    background: radial-gradient(closest-side, var(--surface) calc(100% - 4px), transparent calc(100% - 3.5px)), conic-gradient(var(--tier) calc(var(--p) * 1%), var(--tier-bg) 0);
    color: var(--tier); font-weight: 700; font-size: 15px; font-variant-numeric: tabular-nums; letter-spacing: -0.01em; }
  .s-good { --tier: var(--good); --tier-bg: var(--good-bg); } .s-ok { --tier: var(--ok); --tier-bg: var(--ok-bg); }
  .s-warn { --tier: var(--warn); --tier-bg: var(--warn-bg); } .s-low { --tier: var(--low); --tier-bg: var(--low-bg); }

  .body { grid-column: 3; min-width: 0; }
  .title { display: inline-block; font-weight: 650; font-size: 16px; line-height: 1.35; color: var(--text); text-decoration: none; margin-top: 1px; }
  .title:hover { text-decoration: underline; text-underline-offset: 3px; text-decoration-thickness: 1px; }
  .meta { color: var(--muted); font-size: 14px; margin-top: 2px; }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; margin: 10px 0 0; }
  .tag { font-size: 12px; line-height: 18px; padding: 2px 9px; border-radius: 99px; background: var(--low-bg); color: var(--muted); text-decoration: none; white-space: nowrap; }
  a.tag:hover { color: var(--text); }
  .tag.warn { background: var(--warn-bg); color: var(--warn); }
  .tag.good { background: var(--good-bg); color: var(--good); }
  .tag.bad { background: var(--danger-bg); color: var(--danger); white-space: normal; }
  .tag.doc { background: var(--card); color: var(--text); box-shadow: inset 0 0 0 1px var(--accent); font-weight: 600; }
  .summary { margin: 10px 0 0; max-width: 68ch; }
  .note { margin: 10px 0 0; font-size: 14px; color: var(--muted); }
  .audit { margin: 6px 0 0; padding-left: 20px; font-size: 14px; } .audit li { margin: 6px 0; } .audit-why { color: var(--warn); }
  .flags { margin: 10px 0 0; padding: 10px 12px 10px 28px; background: var(--warn-bg); color: var(--warn); border-radius: 10px; font-size: 14px; }

  /* Disclosures: a small chevron that turns when opened, instead of the browser's blue triangle. */
  details { margin-top: 10px; }
  summary { cursor: pointer; color: var(--muted); font-size: 14px; font-weight: 500; list-style: none; display: inline-flex; align-items: center; gap: 8px; border-radius: 6px; }
  summary::-webkit-details-marker { display: none; }
  summary::before { content: ""; width: 6px; height: 6px; border-right: 1.5px solid currentColor; border-bottom: 1.5px solid currentColor; transform: rotate(-45deg); transition: transform .15s ease; margin-right: 2px; }
  details[open] > summary::before { transform: rotate(45deg) translate(-1px, -1px); }
  summary:hover { color: var(--text); }
  .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 10px; }
  .cols h3 { font-size: 13px; font-weight: 650; margin: 0 0 4px; color: var(--text); }
  .cols ul { margin: 0; padding-left: 18px; }
  .pre { white-space: pre-wrap; font-size: 13px; line-height: 1.55; color: var(--muted); max-height: 380px; overflow: auto; border-top: 1px solid var(--line); margin-top: 12px; padding-top: 12px; }

  .row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  /* A job's actions share one line; anything that opens (a link field, a note) takes the full width. */
  .card-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-start; margin-top: 14px; }
  .card-actions > :empty { display: none; }
  .card-actions .row { margin-top: 0; }
  .card-actions > :has(input, textarea, .working) { flex-basis: 100%; }
  .card-actions > .row:last-child { flex: 1; }
  .card-actions > .row:last-child > .btn.danger:last-child { margin-left: auto; }
  .working { display: inline-flex; align-items: center; gap: 8px; color: var(--accent); font-size: 14px; margin-top: 10px; }
  .status .working { margin-top: 0; }
  .spin { width: 14px; height: 14px; flex: none; border: 2px solid var(--low-bg); border-top-color: var(--accent); border-radius: 50%; animation: spin .8s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
  .empty { text-align: center; color: var(--muted); padding: 56px 0; }

  /* Buttons: filled, not outlined. One solid accent for the action that moves things forward. */
  .btn { border: 0; background: var(--low-bg); color: var(--text); border-radius: 10px; padding: 8px 14px; font: inherit; font-size: 14px; font-weight: 600; line-height: 1.35; white-space: nowrap; cursor: pointer; transition: background-color .15s ease, box-shadow .15s ease; }
  .btn:hover { background: var(--line); }
  .btn.primary { background: var(--accent); color: var(--accent-text); }
  .btn.primary:hover { background: var(--accent); box-shadow: inset 0 0 0 99px rgba(0, 0, 0, .1); }
  .btn.small { padding: 5px 11px; font-size: 13px; border-radius: 8px; }
  .btn.danger { background: transparent; color: var(--danger); }
  .btn.danger:hover { background: var(--danger-bg); }
  .btn:disabled, .btn:disabled:hover { opacity: .45; cursor: default; box-shadow: none; }
  .btn:disabled:not(.primary):hover { background: var(--low-bg); }
  /* The browser's own "Choose file" button, styled like a small filled button. */
  input[type=file] { font: inherit; font-size: 14px; color: var(--muted); max-width: 100%; }
  input[type=file]::file-selector-button { border: 0; background: var(--low-bg); color: var(--text); border-radius: 8px; padding: 5px 11px; margin-right: 10px; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer; transition: background-color .15s ease; }
  input[type=file]::file-selector-button:hover { background: var(--line); }

  /* The bar for what you picked floats above the list and rises in when you pick something. */
  .actions { position: fixed; left: 50%; bottom: 16px; transform: translateX(-50%); width: min(940px, calc(100% - 24px)); background: var(--card); border-radius: 14px; box-shadow: var(--shadow-float); padding: 10px 10px 10px 18px; display: none; z-index: 1; }
  .actions.show { display: block; animation: rise .22s cubic-bezier(.2, .8, .2, 1); }
  @keyframes rise { from { opacity: 0; transform: translate(-50%, 12px); } }
  .actions .inner { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  .actions .inner strong { font-weight: 650; }
  .hint { color: var(--muted); font-size: 13px; }

  .switch { display: inline-flex; align-items: center; gap: 10px; font-size: 14px; color: var(--muted); cursor: pointer; }
  .switch input { width: 36px; height: 22px; appearance: none; background: var(--line); border-radius: 99px; position: relative; cursor: pointer; margin: 0; transition: background-color .15s ease; }
  .switch input::after { content: ""; position: absolute; top: 2px; left: 2px; width: 18px; height: 18px; border-radius: 50%; background: var(--card); box-shadow: var(--shadow-raised); transition: left .15s ease; }
  .switch input:checked { background: var(--accent); }
  .switch input:checked::after { left: 16px; }

  table.grid.num { font-variant-numeric: tabular-nums; }
  table.grid.num th:not(:first-child), table.grid.num td:not(:first-child) { text-align: right; white-space: nowrap; padding-right: 8px; }
  table.grid.num td:first-child { min-width: 8.5em; }
  .table-wrap { overflow-x: auto; margin: 6px 0 4px; }
  .big { font-size: 28px; font-weight: 700; letter-spacing: -0.02em; margin-right: 6px; }
  .panel { background: var(--card); border-radius: 16px; box-shadow: var(--shadow); padding: 18px 20px; margin-bottom: 14px; }
  .panel h2 { font-size: 17px; font-weight: 650; margin: 0 0 4px; }
  .stats { display: grid; grid-template-columns: repeat(6, 1fr); gap: 8px; margin-top: 14px; }
  .stat { border-radius: 12px; background: var(--low-bg); padding: 10px 12px; }
  .stat strong { display: block; font-size: 22px; line-height: 1.2; font-variant-numeric: tabular-nums; }
  .stat span { font-size: 12px; color: var(--muted); }
  .stat.good { background: var(--good-bg); } .stat.good strong, .stat.good span { color: var(--good); }
  .stat.warn { background: var(--warn-bg); } .stat.warn strong, .stat.warn span { color: var(--warn); }
  .stat.bad { background: var(--danger-bg); } .stat.bad strong, .stat.bad span { color: var(--danger); }
  .panel.app { padding: 14px 18px; margin-bottom: 8px; }
  .panel.app a { color: inherit; text-decoration: none; }
  .note.todo { color: var(--warn); font-weight: 600; }
  .stage-pick { display: inline-flex; gap: 8px; align-items: center; }
  .stage-pick select { padding: 4px 8px; font-size: 14px; }
  .stats.four { grid-template-columns: repeat(4, 1fr); }
  .stats.three { grid-template-columns: repeat(3, 1fr); }
  .stat strong { word-break: break-word; }
  .bars { display: grid; grid-template-columns: minmax(90px, max-content) 1fr 32px; gap: 8px 12px; align-items: center; margin-top: 12px; font-size: 14px; }
  .bar-label { color: var(--muted); }
  .bar-track { height: 10px; background: var(--low-bg); border-radius: 99px; overflow: hidden; }
  .bar-fill { display: block; height: 100%; background: var(--accent); border-radius: 99px; }
  .bar-fill.good { background: var(--good); } .bar-fill.warn { background: var(--warn); }
  .bar-n { text-align: right; font-variant-numeric: tabular-nums; }
  table.grid { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 14px; }
  table.grid th { text-align: left; color: var(--muted); font-weight: 600; font-size: 13px; }
  table.grid th, table.grid td { padding: 8px 8px 8px 0; border-bottom: 1px solid var(--line); }
  table.grid tr:last-child td { border-bottom: 0; }
  .panel h3 { font-size: 14px; font-weight: 650; margin: 18px 0 4px; color: var(--text); }
  .panel ul { margin: 4px 0 0; padding-left: 18px; }
  .role { margin-top: 10px; }
  .role strong { font-weight: 650; }
  .phone { display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start; }
  .phone .qr { background: #fff; /* white in both themes: phones only scan dark-on-light */ padding: 10px; border-radius: 12px; line-height: 0; }
  .phone .qr svg { width: 200px; height: 200px; }
  .phone code { font-size: 12px; word-break: break-all; }
  dialog { border: 0; border-radius: 18px; background: var(--card); color: var(--text); padding: 22px 24px; width: min(600px, calc(100% - 32px)); box-shadow: ${DIALOG_SHADOW}; }
  dialog[open] { animation: rise-in .2s cubic-bezier(.2, .8, .2, 1); }
  @keyframes rise-in { from { opacity: 0; transform: translateY(8px); } }
  dialog::backdrop { background: rgba(0, 0, 0, .4); }
  dialog h2 { font-size: 19px; font-weight: 650; letter-spacing: -0.01em; margin: 0 0 4px; }
  dialog label { display: block; font-weight: 600; font-size: 14px; margin-top: 14px; }
  dialog label .hint { font-weight: 400; }
  dialog input[type=url] { width: 100%; font: inherit; padding: 8px 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); color: var(--text); margin-top: 6px; }
  dialog select { width: 100%; margin-top: 6px; }
  dialog textarea { min-height: 180px; margin-top: 6px; }
  .settings-nav { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
  .settings-h { font-size: 15px; font-weight: 650; margin: 26px 0 8px; color: var(--text); scroll-margin-top: 12px; }
  .field { display: grid; gap: 4px; margin-top: 12px; }
  .field label { font-weight: 600; font-size: 14px; }
  .field input[type=text], .field input[type=number], .card-actions input[type=url] { font: inherit; padding: 7px 10px; border: 1px solid var(--line); border-radius: 10px; background: var(--card); color: var(--text); max-width: 100%; }
  .slider { display: flex; gap: 12px; align-items: center; }
  .slider input[type=range] { flex: 1; accent-color: var(--accent); }
  .slider input[type=number] { width: 80px; }
  .cert { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: baseline; padding: 10px 0; border-top: 1px solid var(--line); }
  .cert:first-child { border-top: 0; }
  .add-error { margin: 12px 0 0; padding: 10px 12px; border-radius: 10px; background: var(--danger-bg); color: var(--danger); font-size: 14px; }
  .toast { position: fixed; top: 16px; left: 50%; transform: translateX(-50%); background: var(--text); color: var(--bg); padding: 10px 16px; border-radius: 12px; box-shadow: var(--shadow-float); font-size: 14px; display: none; max-width: calc(100% - 32px); z-index: 2; }
  @media (max-width: 640px) {
    header.top { grid-template-columns: minmax(0, 1fr); }
    .tabs { margin-left: -16px; margin-right: -16px; padding: 0 8px; }
    .top-actions, .mode { justify-self: start; justify-content: flex-start; }
    .card { grid-template-columns: 20px 40px 1fr; gap: 0 12px; padding: 16px 14px; }
    .score { width: 40px; height: 40px; font-size: 14px; }
    .cols { grid-template-columns: 1fr; }
    .stats { grid-template-columns: repeat(3, 1fr); } .stats.four { grid-template-columns: repeat(2, 1fr); }
  }
  @media (prefers-reduced-motion: reduce) {
    .spin { animation: none; }
    .actions.show, dialog[open] { animation: none; }
    *, *::before, *::after { transition: none !important; }
  }
</style>
</head>
<body>
<main>
  <header class="top">
    <h1>Job search run</h1>
    <div class="top-actions">
      <button class="btn" id="phoneBtn" type="button" hidden>On your phone</button>
      <button class="btn" id="add" type="button">Add a job</button>
      <span id="runWrap"><button class="btn primary" id="run" type="button">Run Scout</button></span>
    </div>
    <div class="status" id="status">Loading…</div>
    <label class="mode"><span class="hint">Submitter</span>
      <select id="mode">
      <option value="assist">Assist: fills the form, you click Submit</option>
      <option value="prepare">Prepare: fills and screenshots, never submits</option>
      <option value="auto">Auto: submits when every answer is yours</option>
      </select>
    </label>
  </header>
  <div id="phone"></div>
  <nav class="tabs" role="tablist" id="tabs"></nav>
  <div class="toolbar" id="toolbar"></div>
  <p class="hint" id="lastScout"></p>
  <div id="list"></div>
</main>
<div class="actions" id="actions"><div class="inner" id="actionsInner"></div></div>
<div class="toast" id="toast" role="status"></div>
<dialog id="addDlg" aria-labelledby="addTitle">
  <h2 id="addTitle">Add a job</h2>
  <label for="addUrl">Link to the job <span class="hint">(required)</span></label>
  <input id="addUrl" type="url" placeholder="https://…" required>
  <label for="addDesc">Job description <span class="hint">(optional: paste the posting's text)</span></label>
  <textarea id="addDesc" placeholder="Leave empty to have the posting read from the link."></textarea>
  <p class="note" id="addNote"></p>
  <p class="add-error" id="addError" role="alert" hidden></p>
  <div class="row" id="addButtons"></div>
</dialog>
<dialog id="rejectDlg" aria-labelledby="rejectTitle">
  <h2 id="rejectTitle"></h2>
  <p class="note" id="rejectNote"></p>
  <label for="rejectReason">Reason</label>
  <select id="rejectReason">
    <option value="">Choose a reason…</option>
    ${Object.entries(REJECT_REASONS).map(([id, label]) => `<option value="${id}">${label}</option>`).join('\n    ')}
  </select>
  <div class="row" id="rejectButtons"></div>
</dialog>
<script>
(function () {
  var TABS = [
    { id: 'shortlist', label: 'Shortlist', empty: 'Nothing on your shortlist. Run Scout, or check Below cutoff.' },
    { id: 'tailoring', label: 'Tailoring', empty: 'Nothing being tailored.' },
    { id: 'ready', label: 'Ready to send', empty: 'No applications waiting for your approval.' },
    { id: 'sending', label: 'Sending', empty: 'Nothing waiting for the Submitter.' },
    { id: 'applied', label: 'Applied', empty: '' },
    { id: 'below', label: 'Below cutoff', empty: 'Nothing below the cutoff.' },
    { id: 'stats', label: 'Stats', empty: '' },
    { id: 'settings', label: 'Settings', empty: '' }
  ];
  var ui = {
    tab: 'shortlist', filter: 'all', sort: 'date', data: null, below: null, hash: '',
    picked: new Set(), approve: new Set(), open: new Set(), notes: {}, redoOpen: new Set(), editOpen: new Set(), edits: {}, editScope: {}, busy: false,
    cv: null, cvPreview: null, cvBusy: false, apps: null, archiveFilter: 'all',
    linkOpen: new Set(), links: {}, linkBusy: null,
    // Jobs whose agent you just restarted: their buttons stay locked until the server shows the run.
    restarting: {},
    // Settings being edited: kept here so the page's redraws don't wipe what you're typing.
    cutoff: null, cert: { title: '', issuer: '', year: '', file: null }, certBusy: false, certError: ''
  };
  var $ = function (id) { return document.getElementById(id); };
  try { var saved = localStorage.getItem('mode'); if (saved) $('mode').value = saved; } catch (e) {}
  try { var savedSort = localStorage.getItem('sort'); if (['date', 'score', 'name'].indexOf(savedSort) >= 0) ui.sort = savedSort; } catch (e) {}
  $('mode').addEventListener('change', function () { try { localStorage.setItem('mode', $('mode').value); } catch (e) {} render(); });

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function link(href, cls, text) { var a = el('a', cls, text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; }
  function btn(text, cls, onClick) { var b = el('button', 'btn ' + (cls || ''), text); b.type = 'button'; b.addEventListener('click', onClick); return b; }
  function scoreClass(s) { return s >= 75 ? 's-good' : s >= 65 ? 's-ok' : s >= 55 ? 's-warn' : 's-low'; }
  function day(iso) { return iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''; }
  function time(iso) { return iso ? new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''; }
  function file(j, name) { return '/files/' + j.id + '/' + name.split('/').map(encodeURIComponent).join('/'); }
  function toast(msg) {
    var t = $('toast'); t.textContent = msg; t.style.display = 'block';
    clearTimeout(toast.timer); toast.timer = setTimeout(function () { t.style.display = 'none'; }, 7000);
  }
  // The hosted demo refuses every action; say why rather than "Failed".
  function fail(e) { toast(e.demo ? e.message : 'Failed: ' + e.message); }
  function bullets(title, items) {
    var box = el('div'); box.appendChild(el('h3', null, title));
    var ul = el('ul'); (items.length ? items : ['—']).forEach(function (t) { ul.appendChild(el('li', null, t)); });
    box.appendChild(ul); return box;
  }
  // Details stay open across the 3-second refreshes.
  function keep(details, key) {
    details.open = ui.open.has(key);
    details.addEventListener('toggle', function () { if (details.open) ui.open.add(key); else ui.open.delete(key); });
    return details;
  }

  // ------------------------------------------------------------ server
  function post(action, body) {
    ui.busy = true; render();
    return fetch('/api/' + action, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) { var err = new Error(d.error || r.status); err.demo = Boolean(d.demo); throw err; } return d; }); })
      .finally(function () { ui.busy = false; refresh(true); });
  }
  function refresh(force) {
    var asked = Date.now();
    return fetch('/api/state').then(function (r) { return r.json(); }).then(function (d) {
      var h = JSON.stringify(d);
      ui.data = d;
      // A state asked for after the server took the restart shows its run: the run decides from here.
      Object.keys(ui.restarting).forEach(function (id) { var at = ui.restarting[id]; if (at && at <= asked) delete ui.restarting[id]; });
      if (ui.tab === 'below' && (force || !ui.below)) loadBelow();
      if (ui.tab === 'applied' || ui.tab === 'stats' || ui.tab === 'settings') loadApps();
      // Only redraw when something changed, so typing a note or reading isn't interrupted.
      if (h !== ui.hash || force) { ui.hash = h; render(); }
    }).catch(function (e) { $('status').textContent = 'Lost contact with the review page server: ' + e.message; });
  }
  function loadBelow() { fetch('/api/below-cutoff').then(function (r) { return r.json(); }).then(function (d) { ui.below = d; render(); }); }
  setInterval(refresh, 3000);
  window.addEventListener('focus', function () { refresh(true); });

  // ------------------------------------------------------------ status line
  var STAGES = {
    scouting: 'Scout is collecting and scoring jobs',
    pick: 'waiting for your picks',
    tailoring: 'the Tailor is writing applications',
    review: 'waiting for your approval in Ready to send',
    submitting: 'the Submitter is working',
    working: 'working',
    done: 'finished',
    error: 'stopped with an error (see it in Studio)'
  };
  function scoutRunning(d) {
    return Boolean(d.scouting) || Boolean(d.pipeline && d.pipeline.stage === 'scouting') || d.tasks.some(function (t) { return t.kind === 'scout' && !t.done; });
  }
  function renderStatus(d) {
    var s = $('status'); s.textContent = '';
    if (d.scouting) {
      var total = d.scouting.scored + d.scouting.remaining;
      var line = el('span');
      line.appendChild(el('strong', null, 'Scoring: '));
      line.appendChild(document.createTextNode(d.scouting.scored + ' scored' + (d.scouting.remaining ? ', ' + d.scouting.remaining + ' to go ' : ' ')));
      if (total) { var bar = el('span', 'progress'); var fill = el('span'); fill.style.width = Math.round(100 * d.scouting.scored / total) + '%'; bar.appendChild(fill); line.appendChild(bar); }
      s.appendChild(line);
    }
    if (d.inBatch) {
      var bl = el('span');
      bl.appendChild(el('strong', null, 'Batch scoring: '));
      bl.appendChild(document.createTextNode(d.inBatch + (d.inBatch === 1 ? ' posting is' : ' postings are') + ' being scored at half price. Scores usually arrive within the hour' + (d.scouting ? '.' : '; the next Scout run collects them.')));
      s.appendChild(bl);
    }
    if (d.pipeline && d.pipeline.stage !== 'done') {
      var p = el('span');
      p.appendChild(el('strong', null, 'Pipeline run: '));
      p.appendChild(document.createTextNode(STAGES[d.pipeline.stage] + ' · Submitter mode ' + d.pipeline.mode + ' '));
      if (d.pipeline.stage === 'pick' || d.pipeline.stage === 'review') {
        p.appendChild(btn('End this run', 'small', function () {
          if (confirm('End this pipeline run? Nothing is deleted; your jobs stay where they are.')) post('end').then(function () { toast('Run ended.'); }, fail);
        }));
      }
      s.appendChild(p);
    }
    d.tasks.filter(function (t) { return !t.done; }).forEach(function (t) {
      var w = el('span', 'working'); w.appendChild(el('span', 'spin'));
      var what = { scout: 'Scout running', tailor: 'Tailor working on ', submit: 'Submitter working on ' }[t.kind];
      w.appendChild(document.createTextNode(what + (t.jobIds.length ? t.jobIds.length + ' job(s)' : '') + (t.via === 'langgraph' ? ' (LangGraph)' : '')));
      s.appendChild(w);
    });
    d.tasks.filter(function (t) { return t.error; }).forEach(function (t) { s.appendChild(el('span', 'tag bad', t.kind + ' failed: ' + t.error)); });
    s.appendChild(el('span', 'hint', d.langgraph ? 'LangGraph server on: runs show in Studio' : 'LangGraph server off: this page runs the agents itself'));
    var running = scoutRunning(d);
    var noCv = !(d.cv && d.cv.ready);
    $('run').disabled = noCv || running || ui.busy;
    $('run').textContent = running ? 'Scout is running…' : 'Run Scout';
    // A disabled button gets no hover events, so the tooltip sits on its wrapper.
    $('runWrap').title = noCv ? 'Please upload a CV first' : '';
    $('run').style.pointerEvents = noCv ? 'none' : '';
    $('runWrap').style.cursor = noCv ? 'not-allowed' : '';
    var autoOpt = $('mode').querySelector('option[value=auto]');
    autoOpt.disabled = !d.autoSubmitAllowed;
    autoOpt.textContent = d.autoSubmitAllowed ? 'Auto: submits when every answer is yours' : 'Auto: off (autoSubmit in config/submit.json)';
    if (!d.autoSubmitAllowed && $('mode').value === 'auto') $('mode').value = 'assist';
  }

  // ------------------------------------------------------------ cards
  function jobCard(j, opts) {
    var selectable = opts.select;
    var card = el('article', 'card' + (selectable && selectable.has(j.id) ? ' selected' : ''));
    if (selectable) {
      var box = el('input'); box.type = 'checkbox'; box.checked = selectable.has(j.id);
      box.setAttribute('aria-label', 'Select ' + j.title + ' at ' + j.company);
      box.addEventListener('change', function () { if (box.checked) selectable.add(j.id); else selectable.delete(j.id); render(); });
      card.appendChild(box);
    } else card.appendChild(el('span'));
    var score = el('div', 'score ' + scoreClass(j.score || 0), j.score === null ? '–' : String(j.score));
    score.style.setProperty('--p', String(j.score || 0));
    card.appendChild(score);
    var body = el('div', 'body');
    body.appendChild(link(j.applyPage || j.fullPosting || j.url, 'title', j.title));
    // Alert emails carry no posting date: what's stored is when the alert arrived.
    var when = j.postedAt ? (j.partial ? 'alert ' : 'posted ') + day(j.postedAt) : '';
    var arrangement = j.workplaceType !== 'unknown' && j.location.toLowerCase().replace(/-/g, '').indexOf(j.workplaceType) < 0 ? j.workplaceType : '';
    body.appendChild(el('div', 'meta', [j.company, j.location, arrangement, when, '#' + j.id].filter(Boolean).join(' · ')));
    var tags = el('div', 'tags');
    (opts.tags || []).forEach(function (t) { tags.appendChild(t); });
    if (j.partial) tags.appendChild(el('span', 'tag warn', 'Partial: title, company and location only'));
    if (j.applyPage) tags.appendChild(link(j.applyPage, 'tag good', 'Apply page ↗'));
    if (j.fullPosting && j.fullPosting !== j.applyPage) tags.appendChild(link(j.fullPosting, 'tag', 'Full posting ↗'));
    if (j.source === 'email') tags.appendChild(link(j.url, 'tag', 'Alert link ↗'));
    tags.appendChild(el('span', 'tag', j.source === 'email' ? 'job alert' : j.source === 'manual' ? 'added by you' : j.source));
    body.appendChild(tags);
    if (j.referral) body.appendChild(referralBox(j));
    (opts.extra || []).forEach(function (n) { body.appendChild(n); });
    if (opts.summary !== false && j.summary) body.appendChild(el('p', 'summary', j.summary));
    if (opts.details !== false) {
      var more = keep(el('details'), 'fit-' + j.id);
      more.appendChild(el('summary', null, 'Why it fits, gaps' + (j.description ? ', full posting' : '')));
      var cols = el('div', 'cols');
      cols.appendChild(bullets('Why it fits', j.matchReasons));
      cols.appendChild(bullets('Gaps', j.gaps.concat(j.dealbreakers.map(function (x) { return 'Dealbreaker: ' + x; }))));
      more.appendChild(cols);
      if (j.description) more.appendChild(el('div', 'pre', j.description));
      body.appendChild(more);
    }
    (opts.after || []).forEach(function (n) { body.appendChild(n); });
    card.appendChild(body);
    return card;
  }

  // An employee's referral link found for this job: off until you choose it, on this job only.
  function referralBox(j) {
    var wrap = el('div', 'row');
    var label = el('label', 'note');
    label.style.cssText = 'margin:0;cursor:pointer';
    var box = el('input'); box.type = 'checkbox'; box.checked = j.referral.use; box.disabled = ui.busy;
    box.style.marginRight = '6px';
    box.addEventListener('change', function () {
      var use = box.checked;
      post('referral', { id: j.id, use: use }).then(function () { toast(use ? 'The Submitter will use the referral link for #' + j.id + '.' : 'Back to the plain link for #' + j.id + '.'); if (ui.tab === 'below') loadBelow(); }, fail);
    });
    label.appendChild(box);
    label.appendChild(document.createTextNode(j.referral.use
      ? 'Applying through an employee\u2019s referral link. The company sees them as your referrer, so be ready to say how you found it.'
      : 'Referral link available. Tick to apply through it: the company will see that employee as your referrer.'));
    wrap.appendChild(label);
    wrap.appendChild(link(j.referral.url, 'tag', 'Referral link \u2197'));
    return wrap;
  }

  // View (opens in a new tab) and download links for a tailored CV and cover letter.
  function docLinks(jobId, docs) {
    var out = [], j = { id: jobId };
    [[docs.cv, 'CV'], [docs.letter, 'Cover letter']].forEach(function (d) {
      if (!d[0]) return;
      out.push(link(file(j, d[0]), 'tag doc', d[1] + ' ↗'));
      var dl = el('a', 'tag doc', '⬇'); dl.href = file(j, d[0]) + '?download=1'; dl.setAttribute('download', '');
      dl.title = 'Download the ' + d[1].toLowerCase(); dl.setAttribute('aria-label', dl.title);
      out.push(dl);
    });
    return out;
  }
  function money(d) { return d < 0.01 ? '<$0.01' : '$' + d.toFixed(2); }
  // What Claude calls for this job have cost so far: scoring, lookup, tailoring, form answers.
  function spentTag(j) {
    if (!j.spent) return [];
    var t = el('span', 'tag', money(j.spent));
    t.title = 'Claude calls for this job so far: scoring, looking it up, tailoring and form answers';
    return [t];
  }

  function docTags(j) {
    if (!j.docs) return [];
    var out = docLinks(j.id, j.docs);
    out.push(el('span', 'tag', 'v' + j.docs.version));
    return out;
  }
  // The application's stage, changeable by hand. Applied and the Archive share it.
  function stageSelect(jobId, outcome) {
    var wrap = el('label', 'stage-pick');
    wrap.appendChild(el('span', 'hint', 'Status'));
    var sel = el('select');
    ['awaiting', 'viewed', 'assessment', 'interview', 'offer', 'rejected'].forEach(function (k) {
      var o = el('option', null, STAGE[k][0]); o.value = k; sel.appendChild(o);
    });
    var auto = el('option', null, 'Back to: from emails'); auto.value = 'auto'; sel.appendChild(auto);
    sel.value = outcome ? outcome.stage : 'awaiting';
    sel.addEventListener('change', function () {
      post('setStage', { id: jobId, stage: sel.value }).then(function () { toast(sel.value === 'auto' ? 'Status follows your email again.' : 'Status set to ' + STAGE[sel.value][0] + '.' + (sel.value === 'rejected' ? ' It moves to the Archive in Settings.' : '')); loadApps(); }, fail);
    });
    wrap.appendChild(sel);
    if (outcome && outcome.manual) wrap.appendChild(el('span', 'hint', 'set by you'));
    return wrap;
  }

  // Restarts an agent on one job. The button stays greyed out from the click until the run ends,
  // and comes back only if the run failed again (the job is then still in its failed state).
  function agentRunning(d, kind, id) { return d.tasks.some(function (t) { return t.kind === kind && !t.done && t.jobIds.indexOf(id) >= 0; }); }
  function restartButton(j, kind, text, cls, action, body, done) {
    var b = btn(text, cls, function () {
      if (j.id in ui.restarting) return;
      ui.restarting[j.id] = 0; render();
      post(action, body).then(function (r) { ui.restarting[j.id] = Date.now(); done(r); }, function (e) { delete ui.restarting[j.id]; fail(e); });
    });
    if (!((j.id in ui.restarting) || agentRunning(ui.data, kind, j.id))) return b;
    b.disabled = true;
    // A disabled button gets no hover events, so the tooltip sits on its wrapper.
    b.style.pointerEvents = 'none';
    var w = el('span'); w.title = 'process is running'; w.style.cursor = 'not-allowed'; w.style.display = 'inline-block';
    w.appendChild(b);
    return w;
  }
  // A job's buttons on one line (see .card-actions); a link field or note opened among them takes the full width.
  function cardActions(items) { var box = el('div', 'card-actions'); items.forEach(function (n) { box.appendChild(n); }); return box; }

  function working(text) { var w = el('div', 'working'); w.appendChild(el('span', 'spin')); w.appendChild(document.createTextNode(text)); return w; }

  // Takes a job off every list, whatever stage it's at. A sent application is archived instead.
  // You applied on your own (on LinkedIn, on the company's site): record it, so nothing applies again
  // and other listings of the same job go. With "ask", a slip of the finger doesn't move a job to Applied.
  function appliedButton(j, ask) {
    return btn('I applied myself', 'small', function () {
      if (ask && !confirm('Record #' + j.id + ' ' + j.company + ' — ' + j.title + ' as applied? It moves to Applied, and other listings of the same job are removed.')) return;
      post('markApplied', { id: j.id }).then(function (res) {
        ui.picked.delete(j.id); ui.approve.delete(j.id);
        var more = res && res.otherListings ? ' ' + res.otherListings + ' other listing' + (res.otherListings === 1 ? '' : 's') + ' of it removed.' : '';
        toast('Recorded #' + j.id + ' as applied.' + more);
      }, fail);
    });
  }

  // Asks why before an application you picked is dropped, so Stats can count the reasons. Nothing is
  // preselected: a default would be clicked through and make the counts meaningless.
  function askReason(verb, j, done) {
    var dlg = $('rejectDlg'), sel = $('rejectReason'), row = $('rejectButtons');
    $('rejectTitle').textContent = verb + ' #' + j.id + ' ' + j.company + '?';
    $('rejectNote').textContent = j.title + '. It leaves every list and is not applied to.';
    sel.value = '';
    row.textContent = '';
    row.appendChild(el('span', 'spacer'));
    row.appendChild(btn('Cancel', '', function () { dlg.close(); }));
    var go = btn(verb, 'danger', function () { dlg.close(); done(sel.value); });
    go.disabled = true;
    row.appendChild(go);
    sel.onchange = function () { go.disabled = !sel.value; };
    dlg.showModal();
    sel.focus();
  }

  // "posting": a job you haven't picked yet. It also offers "I applied myself", and asks no reason:
  // the reasons are for applications.
  function removeRow(j, posting) {
    var row = el('div', 'row');
    if (posting) row.appendChild(appliedButton(j, true));
    row.appendChild(btn('Remove', 'small danger', function () {
      var remove = function (reason) {
        post('remove', { id: j.id, reason: reason }).then(function () { ui.picked.delete(j.id); ui.approve.delete(j.id); toast('Removed #' + j.id + '.'); }, fail);
      };
      if (!posting) return askReason('Remove', j, remove);
      if (confirm('Remove #' + j.id + ' ' + j.company + ' — ' + j.title + '? It leaves every list and is not applied to.')) remove();
    }));
    return row;
  }

  function redoBox(j) {
    var wrap = el('div');
    if (!ui.redoOpen.has(j.id)) return wrap;
    var ta = el('textarea'); ta.placeholder = 'What should change? e.g. "lead with the integration work, keep it to one page"';
    ta.setAttribute('aria-label', 'Note for the Tailor');
    ta.value = ui.notes[j.id] || '';
    ta.addEventListener('input', function () { ui.notes[j.id] = ta.value; });
    wrap.appendChild(ta);
    var row = el('div', 'row');
    row.appendChild(btn('Tailor again with this note', 'primary small', function () {
      var note = (ui.notes[j.id] || '').trim();
      if (note.length < 3) return toast('Write what should change first.');
      post('redo', { id: j.id, note: note, mode: $('mode').value }).then(function () {
        ui.redoOpen.delete(j.id); delete ui.notes[j.id]; ui.approve.delete(j.id); ui.tab = 'tailoring';
        toast('Tailoring #' + j.id + ' again.');
      }, fail);
    }));
    row.appendChild(btn('Cancel', 'small', function () { ui.redoOpen.delete(j.id); render(); }));
    wrap.appendChild(row);
    return wrap;
  }

  // Edit the version you're looking at by an instruction. Same rules and fact-check as tailoring; only
  // the document you pick changes.
  function editBox(j) {
    var wrap = el('div');
    if (!ui.editOpen.has(j.id)) return wrap;
    var pick = el('label', 'stage-pick');
    pick.appendChild(el('span', 'hint', 'Edit'));
    var sel = el('select');
    sel.setAttribute('aria-label', 'What to edit');
    [['both', 'CV and cover letter'], ['cv', 'CV only'], ['letter', 'Cover letter only']].forEach(function (o) {
      var opt = el('option', null, o[1]); opt.value = o[0]; sel.appendChild(opt);
    });
    sel.value = ui.editScope[j.id] || 'both';
    sel.addEventListener('change', function () { ui.editScope[j.id] = sel.value; });
    pick.appendChild(sel);
    wrap.appendChild(pick);
    var ta = el('textarea'); ta.placeholder = 'How should it change? e.g. "shorten the summary to two sentences" or "open the letter with the WhatsApp work"';
    ta.setAttribute('aria-label', 'Edit instructions for Claude');
    ta.value = ui.edits[j.id] || '';
    ta.addEventListener('input', function () { ui.edits[j.id] = ta.value; });
    wrap.appendChild(ta);
    wrap.appendChild(el('p', 'hint', 'Claude edits v' + (j.docs ? j.docs.version : '') + ' and keeps the rest as it is. The tailoring rules still apply: nothing your CV does not back is added, and the result is fact-checked and fitted to the page again as a new version.'));
    var row = el('div', 'row');
    row.appendChild(btn('Apply edit', 'primary small', function () {
      var note = (ui.edits[j.id] || '').trim();
      if (note.length < 3) return toast('Write what should change first.');
      var scope = ui.editScope[j.id] || 'both';
      post('edit', { id: j.id, note: note, scope: scope, mode: $('mode').value }).then(function () {
        ui.editOpen.delete(j.id); delete ui.edits[j.id]; delete ui.editScope[j.id]; ui.approve.delete(j.id); ui.tab = 'tailoring';
        toast('Editing #' + j.id + (scope === 'cv' ? ' (CV)' : scope === 'letter' ? ' (cover letter)' : '') + '.');
      }, fail);
    }));
    row.appendChild(btn('Cancel', 'small', function () { ui.editOpen.delete(j.id); render(); }));
    wrap.appendChild(row);
    return wrap;
  }

  // The cover letter reuses wording from your recent letters: what repeats, and a one-click fresh rewrite.
  function letterReuseBox(j) {
    var lr = j.docs.letterReuse, box = el('div');
    var ul = el('ul', 'flags');
    lr.messages.forEach(function (m) { ul.appendChild(el('li', null, 'Cover letter: ' + m)); });
    box.appendChild(ul);
    var row = el('div', 'row');
    row.appendChild(btn('Redo with fresh wording', 'small', function () { ui.notes[j.id] = lr.redoNote; ui.redoOpen.add(j.id); render(); }));
    box.appendChild(row);
    return box;
  }

  // CV bullets that break a writing rule: a weak opener, a pronoun, a spelled-out number, over two lines.
  function styleBox(j) {
    var s = j.docs.style, n = s.notes.length;
    var box = keep(el('details'), 'style-' + j.id);
    box.appendChild(el('summary', null, 'CV wording: ' + n + (n === 1 ? ' bullet' : ' bullets') + ' to tighten'));
    var ul = el('ul');
    s.notes.forEach(function (note) {
      var li = el('li', null, '“' + note.text + '”');
      var why = el('ul');
      note.problems.forEach(function (p) { why.appendChild(el('li', 'hint', p)); });
      if (note.fromCv) why.appendChild(el('li', 'hint', 'This is your CV’s own wording: fix it once in your CV (Settings → Your CV shows the full check).'));
      li.appendChild(why); ul.appendChild(li);
    });
    box.appendChild(ul);
    if (s.redoNote) {
      var row = el('div', 'row');
      row.appendChild(btn('Redo with tighter wording', 'small', function () { ui.notes[j.id] = s.redoNote; ui.redoOpen.add(j.id); render(); }));
      box.appendChild(row);
    }
    return box;
  }

  // Which of the posting's key terms the tailored CV uses word for word, as a keyword-matching ATS sees it.
  function keywordBox(j) {
    var kw = j.docs.keywords;
    var box = keep(el('details'), 'keywords-' + j.id);
    box.appendChild(el('summary', null, 'ATS keywords: ' + kw.matched + ' of ' + kw.total + ' in the CV word for word' + (kw.requiredTotal ? ' (' + kw.requiredMatched + ' of ' + kw.requiredTotal + ' must-haves)' : '') + ', ' + kw.supported + ' backed by your CV'));
    var groups = [
      ['matched', 'In the CV', 'good'],
      ['left_out', 'Your CV uses these, this version left them out', 'warn'],
      ['reworded', 'Your CV shows these in other words', 'warn'],
      ['missing', 'Not in your CV (never added)', 'bad']
    ];
    groups.forEach(function (g) {
      var items = kw.items.filter(function (i) { return i.status === g[0]; });
      if (!items.length) return;
      box.appendChild(el('p', 'note', g[1] + ':'));
      var tags = el('div', 'tags');
      items.forEach(function (i) {
        var t = el('span', 'tag ' + g[2], i.term + (i.required ? '' : ' (nice to have)'));
        if (i.evidence) t.title = 'Your CV: ' + i.evidence;
        tags.appendChild(t);
      });
      box.appendChild(tags);
    });
    if (kw.redoNote) {
      var row = el('div', 'row');
      row.appendChild(btn('Redo using the terms your CV backs up', 'small', function () {
        ui.notes[j.id] = kw.redoNote; ui.redoOpen.add(j.id); render();
      }));
      box.appendChild(row);
    }
    return box;
  }

  // A link to the company's own page for the job. What it does depends on where the job is:
  // on the Shortlist it reads the full posting and tailors from it; once the application is written
  // (Ready to send, stuck in Sending) it's simply where to apply, so it goes to the Submitter.
  var LINK = {
    tailor: { button: 'Fetch and tailor', busy: 'Reading the page, then scoring and tailoring…',
      note: "The company's own page for this job (from LinkedIn's Apply button, a careers site…). It's read in a hidden browser, the full posting is copied from it and scored, and your application is tailored from it. About 2–3¢ plus tailoring." },
    ready: { button: 'Approve and apply there', busy: 'Checking the page, then sending…',
      note: "Where to apply for this job (from LinkedIn's Apply button, a careers site…). Your application is already written, so this approves it and the Submitter applies on that page. The page is checked first: it must be open and about this job. No cost." },
    sending: { button: 'Apply there', busy: 'Checking the page, then sending…',
      note: "Where to apply for this job (from LinkedIn's Apply button, a careers site…). The Submitter applies on that page with your written application. The page is checked first: it must be open and about this job. No cost." }
  };
  function linkBox(j, stage) {
    var t = LINK[stage];
    var wrap = el('div');
    if (ui.linkBusy === j.id) { wrap.appendChild(working(t.busy)); return wrap; }
    if (!ui.linkOpen.has(j.id)) {
      var r = el('div', 'row');
      r.appendChild(btn(stage === 'tailor' ? 'Paste application link' : 'Paste where to apply', 'small', function () { ui.linkOpen.add(j.id); render(); }));
      wrap.appendChild(r);
      return wrap;
    }
    wrap.appendChild(el('p', 'note', t.note));
    var inp = el('input'); inp.type = 'url'; inp.placeholder = 'https://…'; inp.setAttribute('aria-label', 'Application link');
    inp.value = ui.links[j.id] || '';
    inp.style.cssText = 'width:100%;margin-top:8px';
    inp.addEventListener('input', function () { ui.links[j.id] = inp.value; });
    wrap.appendChild(inp);
    var row = el('div', 'row');
    row.appendChild(btn(t.button, 'primary small', function () {
      var url = (ui.links[j.id] || '').trim();
      if (!url) return toast('Paste the link first.');
      var force = false;
      if (stage === 'ready' && j.docs && j.docs.unverified.length) {
        if (!confirm('This application has claims the fact-check could not verify against your CV:\n\n' + j.docs.unverified.join('\n') + '\n\nSend anyway?')) return;
        force = true;
      }
      ui.linkBusy = j.id; render();
      post('useLink', { id: j.id, url: url, mode: $('mode').value, force: force }).then(function (r) {
        if (r.ok) {
          ui.linkOpen.delete(j.id); delete ui.links[j.id]; ui.picked.delete(j.id); ui.approve.delete(j.id);
          if (r.stage === 'tailor') { ui.tab = 'tailoring'; toast('Full posting found' + (r.score !== null ? ' (score ' + r.score + ')' : '') + ': tailoring #' + j.id + ' from it.'); }
          else { ui.tab = 'sending'; toast('Applying on that page (' + r.mode + ' mode).'); }
        } else if (r.closed) { ui.linkOpen.delete(j.id); toast('That job is no longer accepting applications: removed.'); }
        else toast('Not used: ' + r.reason + '.');
      }, fail).finally(function () { ui.linkBusy = null; render(); });
    }));
    row.appendChild(btn('Cancel', 'small', function () { ui.linkOpen.delete(j.id); render(); }));
    wrap.appendChild(row);
    return wrap;
  }

  // ------------------------------------------------------------ layout
  function renderTabs(d) {
    var nav = $('tabs'); nav.textContent = '';
    var c = { shortlist: d.shortlist.length, tailoring: d.tailoring.length, ready: d.ready.length, sending: d.sending.length, applied: ui.apps ? ui.apps.rows.filter(function (r) { return !r.archived; }).length : null, below: ui.below ? ui.below.length : null, stats: null, settings: null };
    TABS.forEach(function (t) {
      var b = el('button', null, t.label); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(ui.tab === t.id));
      if (c[t.id] !== null) b.appendChild(el('span', 'n' + ((t.id === 'ready' || t.id === 'shortlist') && c[t.id] ? ' hot' : ''), String(c[t.id])));
      b.addEventListener('click', function () { ui.tab = t.id; if (t.id === 'below') loadBelow(); if (t.id === 'settings') loadCv(); if (t.id === 'applied' || t.id === 'stats' || t.id === 'settings') loadApps(); render(); });
      nav.appendChild(b);
    });
  }

  function filtered(list) {
    return list.filter(function (j) { return ui.filter === 'all' || (ui.filter === 'partial' ? j.partial : !j.partial); });
  }

  // The server already sends the shortlist newest day first, then by score, so 'date' keeps its order
  // and ties in the other sorts fall back to it.
  var SORTS = [['date', 'Newest'], ['score', 'Score'], ['name', 'Name']];
  function sorted(list, by) {
    var out = list.slice();
    if (by === 'score') out.sort(function (a, b) { return (b.score === null ? -1 : b.score) - (a.score === null ? -1 : a.score); });
    if (by === 'name') out.sort(function (a, b) { return a.title.trim().localeCompare(b.title.trim()) || a.company.localeCompare(b.company); });
    return out;
  }

  function renderToolbar(list, selectable) {
    var bar = $('toolbar'); bar.textContent = '';
    if (ui.tab === 'shortlist' || ui.tab === 'below') {
      var seg = el('div', 'seg');
      [['all', 'All'], ['full', 'Full postings'], ['partial', 'Partial']].forEach(function (f) {
        var b = el('button', null, f[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(ui.filter === f[0]));
        b.addEventListener('click', function () { ui.filter = f[0]; render(); });
        seg.appendChild(b);
      });
      bar.appendChild(seg);
    }
    if (ui.tab === 'shortlist') {
      var sort = el('div', 'seg'); sort.setAttribute('role', 'group'); sort.setAttribute('aria-label', 'Sort by');
      SORTS.forEach(function (s) {
        var b = el('button', null, s[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(ui.sort === s[0]));
        if (s[0] === 'name') b.title = 'Job title, A to Z';
        b.addEventListener('click', function () { ui.sort = s[0]; try { localStorage.setItem('sort', ui.sort); } catch (e) {} render(); });
        sort.appendChild(b);
      });
      var by = el('span', 'sort', 'Sort by'); by.appendChild(sort); bar.appendChild(by);
    }
    bar.appendChild(el('span', 'spacer'));
    if (selectable && list.length) {
      var lab = el('label', 'all'); var all = el('input'); all.type = 'checkbox';
      all.checked = list.every(function (j) { return selectable.has(j.id); });
      all.addEventListener('change', function () { list.forEach(function (j) { if (all.checked) selectable.add(j.id); else selectable.delete(j.id); }); render(); });
      lab.appendChild(all); lab.appendChild(document.createTextNode(' Select all shown')); bar.appendChild(lab);
    }
  }

  function renderActions(d) {
    var box = $('actions'), inner = $('actionsInner'); inner.textContent = '';
    if ((ui.tab === 'shortlist' || ui.tab === 'below') && ui.picked.size) {
      inner.appendChild(el('strong', null, ui.picked.size + ' selected'));
      // The pipeline only takes picks at its pick step, after scoring.
      var waitScout = scoutRunning(d) && !(d.pipeline && d.pipeline.stage === 'pick');
      if (waitScout) inner.appendChild(el('span', 'hint', 'You can send them once scoring finishes.'));
      inner.appendChild(el('span', 'spacer'));
      inner.appendChild(btn('Clear', '', function () { ui.picked.clear(); render(); }));
      inner.appendChild(btn('Dismiss', '', function () {
        var ids = Array.from(ui.picked);
        if (!confirm('Dismiss ' + ids.length + ' job(s)? They leave your shortlist.')) return;
        post('dismiss', { ids: ids }).then(function () { ui.picked.clear(); toast('Dismissed ' + ids.length + '.'); }, fail);
      }));
      var send = btn('Send to Tailor', 'primary', function () {
        var ids = Array.from(ui.picked);
        post('pick', { ids: ids, mode: $('mode').value }).then(function (r) {
          ui.picked.clear(); ui.tab = 'tailoring';
          toast('Tailoring ' + (r.picked ? r.picked.length : ids.length) + ' job(s)' + (r.via === 'pipeline' ? ' in your pipeline run.' : '.'));
        }, fail);
      });
      send.disabled = waitScout || ui.busy;
      inner.appendChild(send);
    } else if (ui.tab === 'ready' && ui.approve.size) {
      var chosen = d.ready.filter(function (j) { return ui.approve.has(j.id); });
      var flagged = chosen.filter(function (j) { return j.docs && j.docs.unverified.length; });
      var inPipeline = d.pipeline && d.pipeline.stage === 'review';
      var mode = inPipeline ? d.pipeline.mode : $('mode').value;
      inner.appendChild(el('strong', null, chosen.length + ' selected'));
      inner.appendChild(el('span', 'hint', 'Submitter mode: ' + mode + (inPipeline ? ' (set when the pipeline run started)' : '')));
      inner.appendChild(el('span', 'spacer'));
      inner.appendChild(btn('Clear', '', function () { ui.approve.clear(); render(); }));
      var go = btn('Approve and send', 'primary', function () {
        var force = false;
        if (flagged.length) {
          var lines = flagged.map(function (j) { return '#' + j.id + ' ' + j.company + ': ' + j.docs.unverified.join('; '); }).join('\n');
          if (!confirm(flagged.length + ' application(s) have claims the fact-check could not verify against your CV:\n\n' + lines + '\n\nSend anyway?')) return;
          force = true;
        }
        var ids = chosen.map(function (j) { return j.id; });
        post('approve', { ids: ids, force: force, mode: $('mode').value }).then(function (r) {
          ui.approve.clear(); ui.tab = 'sending';
          var yours = r.manual ? r.manual.length : 0;
          if (yours && yours === ids.length) toast(yours === 1 ? 'Approved. This one is on a site the Submitter does not apply on: apply there, then click "I applied myself".' : 'Approved ' + yours + '. They are on sites the Submitter does not apply on: apply there, then click "I applied myself" on each.');
          else toast('Approved ' + ids.length + '. ' + (yours ? yours + ' of them wait for you to apply yourself. ' : '') + (r.mode === 'assist' ? 'A browser window opens with each form filled: check it and click Submit.' : r.mode === 'prepare' ? 'Prepare mode: forms are filled and screenshotted, nothing is submitted.' : 'Auto mode: forms are submitted when every answer is yours.'));
        }, fail);
      });
      go.disabled = ui.busy;
      inner.appendChild(go);
    }
    box.classList.toggle('show', inner.childNodes.length > 0);
  }

  function render() {
    var d = ui.data; if (!d) return;
    renderStatus(d);
    renderTabs(d);
    var root = $('list'); root.textContent = '';
    var tab = TABS.filter(function (t) { return t.id === ui.tab; })[0];
    var list = [];
    $('lastScout').textContent = ui.tab !== 'shortlist' ? '' : d.lastScoutAt ? 'Scout last ran on ' + time(d.lastScoutAt) + '.' : 'Scout hasn’t finished a run yet.';
    if (ui.tab === 'shortlist' || ui.tab === 'below') {
      list = filtered(ui.tab === 'shortlist' ? sorted(d.shortlist, ui.sort) : (ui.below || []));
      renderToolbar(list, ui.picked);
      list.forEach(function (j) { root.appendChild(jobCard(j, { select: ui.picked, after: [cardActions([linkBox(j, 'tailor'), removeRow(j, true)])] })); });
    } else if (ui.tab === 'tailoring') {
      list = d.tailoring; renderToolbar(list, null);
      list.forEach(function (j) {
        var extra = [];
        if (j.status === 'tailor_error') {
          extra.push(el('p', 'note', 'Tailoring failed: ' + (j.reason || 'unknown error')));
          var r = el('div', 'row');
          r.appendChild(restartButton(j, 'tailor', 'Try again', 'small', 'retry', { ids: [j.id], mode: $('mode').value }, function () { toast('Tailoring #' + j.id + ' again.'); }));
          extra.push(r);
        } else {
          var tailoring = d.tasks.some(function (t) { return t.kind === 'tailor' && !t.done && t.jobIds.indexOf(j.id) >= 0; }) || (d.pipeline && d.pipeline.stage === 'tailoring');
          if (tailoring) extra.push(working(j.reason && j.reason.indexOf('redo:') === 0 ? 'Tailoring again:' + j.reason.slice(5) : j.reason && j.reason.indexOf('edit:') === 0 ? 'Editing, then fact-checking:' + j.reason.slice(5) : 'Writing the CV and cover letter, then fact-checking them'));
          else {
            extra.push(el('p', 'note', 'Picked, waiting for the Tailor.'));
            var r2 = el('div', 'row');
            r2.appendChild(restartButton(j, 'tailor', 'Start the Tailor', 'small primary', 'pick', { ids: [j.id], mode: $('mode').value }, function () { toast('Tailoring #' + j.id + '.'); }));
            extra.push(r2);
          }
        }
        extra.push(removeRow(j));
        root.appendChild(jobCard(j, { extra: extra, summary: false, details: false, tags: j.status === 'tailor_error' ? [el('span', 'tag bad', 'failed')] : [] }));
      });
    } else if (ui.tab === 'ready') {
      list = d.ready; renderToolbar(list, ui.approve);
      if (!d.requireApproval) root.appendChild(el('p', 'note', 'Review is off: applications go straight to the Submitter after tailoring. Only ones with claims the fact-check could not verify wait here for you.'));
      list.forEach(function (j) {
        var extra = [];
        if (j.docs && j.docs.unverified.length) {
          var ul = el('ul', 'flags');
          j.docs.unverified.forEach(function (x) { ul.appendChild(el('li', null, 'Not verified against your CV: ' + x)); });
          extra.push(ul);
        }
        if (j.docs && j.docs.feedback) extra.push(el('p', 'note', 'Your note for this version: ' + j.docs.feedback));
        if (j.docs && j.docs.letterReuse) extra.push(letterReuseBox(j));
        var after = [];
        if (j.docs && j.docs.pdfText && !j.docs.pdfText.ok) {
          var pt = el('ul', 'flags'); pt.appendChild(el('li', null, 'PDF text: ' + j.docs.pdfText.message + ' An applicant tracking system reads this text, not the page. It comes from how the PDF was made (the font, or the browser that printed it), not from the wording, so a redo will not change it.'));
          after.push(pt);
        }
        if (j.docs && j.docs.keywords) after.push(keywordBox(j));
        if (j.docs && j.docs.style) after.push(styleBox(j));
        if (j.docs && j.docs.report) {
          var rep = keep(el('details'), 'report-' + j.id);
          rep.appendChild(el('summary', null, 'Tailoring report: what was emphasized, gaps, warnings'));
          rep.appendChild(el('div', 'pre', j.docs.report));
          after.push(rep);
        }
        var row = el('div', 'row');
        row.appendChild(btn('Edit', 'small', function () { ui.redoOpen.delete(j.id); ui.editOpen.add(j.id); render(); }));
        row.appendChild(btn('Redo with a note', 'small', function () { ui.editOpen.delete(j.id); ui.redoOpen.add(j.id); render(); }));
        row.appendChild(btn('Reject', 'small danger', function () {
          askReason('Reject', j, function (reason) {
            post('reject', { ids: [j.id], reason: reason }).then(function () { ui.approve.delete(j.id); toast('Rejected #' + j.id + '.'); }, fail);
          });
        }));
        after.push(cardActions([row, editBox(j), redoBox(j), linkBox(j, 'ready')]));
        var tags = docTags(j);
        if (j.manualOnly) {
          var mo = el('span', 'tag', 'Apply yourself: ' + j.manualOnly.site);
          mo.title = j.manualOnly.why + '. After you approve, this job waits in Sending for you to apply.';
          tags.push(mo);
        }
        if (j.docs && j.docs.unverified.length) tags.push(el('span', 'tag warn', j.docs.unverified.length + ' to check'));
        if (j.docs && j.docs.style) {
          var sn = j.docs.style.notes.length;
          var st = el('span', 'tag warn', 'Wording ' + sn);
          st.title = sn + (sn === 1 ? ' bullet breaks' : ' bullets break') + ' a CV writing rule';
          tags.push(st);
        }
        if (j.docs && j.docs.pdfText) {
          var ptOk = j.docs.pdfText.ok;
          var ptTag = el('span', 'tag ' + (ptOk ? 'good' : 'bad'), ptOk ? 'PDF reads as text' : 'PDF text problem');
          ptTag.title = j.docs.pdfText.message;
          tags.push(ptTag);
        }
        if (j.docs && j.docs.letterReuse) {
          var lr = j.docs.letterReuse;
          tags.push(el('span', 'tag ' + (lr.sameCompany ? 'bad' : 'warn'), lr.sameCompany ? 'Letter repeats one to ' + j.company : 'Letter repeats earlier ones'));
        }
        if (j.docs && j.docs.keywords) {
          var kw = j.docs.keywords;
          // Green only when most terms and at least half the must-haves are there word for word.
          var strong = kw.matched / kw.total >= 0.6 && (!kw.requiredTotal || kw.requiredMatched / kw.requiredTotal >= 0.5);
          var t = el('span', 'tag ' + (strong ? 'good' : 'warn'), 'Keywords ' + kw.matched + '/' + kw.total);
          t.title = kw.matched + " of the posting's " + kw.total + ' key terms appear in this CV word for word';
          tags.push(t);
        }
        root.appendChild(jobCard(j, { select: ui.approve, tags: tags.concat(spentTag(j)), extra: extra, after: after, summary: false }));
      });
    } else if (ui.tab === 'sending') {
      list = d.sending; renderToolbar(list, null);
      list.forEach(function (j) {
        var extra = [], tags = docTags(j);
        if (j.status === 'approved') {
          var submitting = d.tasks.some(function (t) { return t.kind === 'submit' && !t.done && t.jobIds.indexOf(j.id) >= 0; }) || (d.pipeline && d.pipeline.stage === 'submitting');
          if (submitting) extra.push(working('Submitter is filling the form' + ($('mode').value === 'assist' ? ': check the browser window and click Submit' : '')));
          else {
            extra.push(el('p', 'note', 'Approved, waiting for the Submitter.'));
            var r0 = el('div', 'row');
            r0.appendChild(restartButton(j, 'submit', 'Start the Submitter', 'small primary', 'retry', { ids: [j.id], mode: $('mode').value }, function () { toast('Submitter started.'); }));
            extra.push(r0);
          }
        } else {
          tags.unshift(el('span', 'tag ' + (j.status === 'failed' ? 'bad' : 'warn'), j.status === 'failed' ? 'failed' : 'needs you'));
          if (j.last) extra.push(el('p', 'note', time(j.last.at) + ' (' + j.last.mode + '): ' + (j.last.reason || j.last.outcome)));
          // Handed to you at approval, with no attempt behind it: say why.
          else if (j.manualOnly) extra.push(el('p', 'note', j.manualOnly.site + ': ' + j.manualOnly.why + '. Once you have applied, click "I applied myself".'));
          if (j.last && j.last.screenshot) extra.push(link(file(j, j.last.screenshot), 'tag', 'Screenshot of the form ↗'));
          var r = el('div', 'row');
          // LinkedIn and Indeed can't be applied to automatically; a copy site has no form.
          var noForm = j.manualOnly || (j.last && /LinkedIn|Indeed|no application form|doesn't mention/.test(j.last.reason || ''));
          if (noForm) {
            r.appendChild(btn("Find the company's application page (~7¢)", 'small primary', function () {
              toast('Looking for the application page…');
              post('findApplyPage', { id: j.id, mode: $('mode').value }).then(function (res) {
                if (res.closed) toast('That job is no longer accepting applications: removed.');
                else if (res.found) toast('Found it: the Submitter is applying (' + res.mode + ' mode).');
                else toast('No application page found: ' + res.reason + '. Apply via the alert link, then click "I applied myself".');
              }, fail);
            }));
            r.appendChild(link(j.url, 'btn small', 'Apply via the alert link ↗'));
          } else {
            r.appendChild(restartButton(j, 'submit', 'Open it in the browser to finish', 'small primary', 'retry', { ids: [j.id], mode: 'assist' }, function () {
              toast('Opening the form: check it and click Submit.');
            }));
          }
          r.appendChild(appliedButton(j, false));
          extra.push(r);
          extra.push(linkBox(j, 'sending'));
        }
        extra.push(removeRow(j));
        root.appendChild(jobCard(j, { tags: tags, extra: extra, summary: false, details: false }));
      });
    }
    if (ui.tab === 'settings') { $('toolbar').textContent = ''; renderSettings(root, d); renderActions(d); return; }
    if (ui.tab === 'applied') { $('toolbar').textContent = ''; renderApplications(root, 'applied'); renderActions(d); return; }
    if (ui.tab === 'stats') { $('toolbar').textContent = ''; renderStats(root); renderActions(d); return; }
    if (!list.length) root.appendChild(el('p', 'empty', ui.tab === 'below' && !ui.below ? 'Loading…' : tab.empty));
    renderActions(d);
  }

  // ------------------------------------------------------------ stats and archive (the Archiver's report)
  var APPS_HASH = '';
  function loadApps() {
    fetch('/api/applications').then(function (r) { return r.json(); }).then(function (a) {
      var h = JSON.stringify(a); if (h === APPS_HASH) return;
      APPS_HASH = h; ui.apps = a; render();
    });
  }
  var STAGE = { awaiting: ['Waiting', ''], viewed: ['Viewed', ''], assessment: ['Assessment', 'warn'], interview: ['Interview', 'good'], offer: ['Offer', 'good'], rejected: ['Rejected', 'bad'] };
  var STAGE_ORDER = ['awaiting', 'viewed', 'assessment', 'interview', 'offer'];
  var KIND = { confirmation: 'Received', viewed: 'Viewed', rejection: 'Rejected', assessment: 'Assessment', interview: 'Interview', offer: 'Offer', update: 'Update' };
  function pct(x) { return Math.round(x * 100) + '%'; }
  function reachedAtLeast(r, stage) { return STAGE_ORDER.indexOf(r.reached) >= STAGE_ORDER.indexOf(stage); }
  function replied(r) { return r.stage === 'rejected' || reachedAtLeast(r, 'assessment'); }

  // When the Archiver last read your email, and a button to run it now.
  function archiverBar(a) {
    var top = el('div', 'row'); top.style.marginTop = '0'; top.style.alignItems = 'center';
    var running = a.lastRun && !a.lastRun.finishedAt;
    top.appendChild(el('span', 'hint', running ? 'The Archiver is reading your email…' : a.lastRun ? 'Email last checked ' + time(a.lastRun.finishedAt) + '. Checked every hour.' : 'The Archiver hasn’t run yet.'));
    top.appendChild(el('span', 'spacer'));
    var check = btn(running ? 'Checking…' : 'Check email now', 'small', function () {
      post('archive').then(function (r) { toast(r.started ? 'Reading new email. Replies show up as they are sorted.' : 'Already checking.'); loadApps(); }, fail);
    });
    check.disabled = Boolean(running);
    top.appendChild(check);
    return top;
  }

  // Horizontal bars: [label, count, class] scaled to the largest.
  function bars(items, total) {
    var box = el('div', 'bars');
    var max = Math.max(1, total || 0, Math.max.apply(null, items.map(function (i) { return i[1]; })));
    items.forEach(function (i) {
      box.appendChild(el('span', 'bar-label', i[0]));
      var track = el('span', 'bar-track'); var fill = el('span', 'bar-fill ' + (i[2] || ''));
      fill.style.width = (i[1] / max * 100) + '%'; track.appendChild(fill); box.appendChild(track);
      box.appendChild(el('span', 'bar-n', String(i[1])));
    });
    return box;
  }

  function renderStats(root) {
    var a = ui.apps;
    if (!a) { root.appendChild(el('p', 'empty', 'Loading…')); return; }
    var s = a.stats, rows = a.rows;
    var head = el('div', 'panel');
    head.appendChild(archiverBar(a));
    var tiles = el('div', 'stats');
    [['Applied', s.applied, ''], ['Waiting', s.awaiting + s.viewed, ''], ['Assessment', s.assessment, 'warn'], ['Interview', s.interview, 'good'], ['Offer', s.offer, 'good'], ['Rejected', s.rejected, 'bad']].forEach(function (t) {
      var b = el('div', 'stat ' + t[2]); b.appendChild(el('strong', null, String(t[1]))); b.appendChild(el('span', null, t[0])); tiles.appendChild(b);
    });
    head.appendChild(tiles);
    // The same applications, by who sent them: this tool, or you (from your email, or marked by you).
    var how = el('div', 'stats three');
    [['All applications', s.applied], ['Sent with this tool', s.viaTool], ['Sent by you', s.manual]].forEach(function (t) {
      var b = el('div', 'stat'); b.appendChild(el('strong', null, String(t[1]))); b.appendChild(el('span', null, t[0])); how.appendChild(b);
    });
    head.appendChild(how);
    var rates = el('div', 'stats');
    [['Response rate', pct(s.responseRate)], ['Reached an interview', pct(s.interviewRate)], ['Average wait for a reply', s.avgDaysToReply === null ? '—' : s.avgDaysToReply.toFixed(1) + ' days'], ['No reply after ' + s.quietDays + '+ days', String(s.quiet)]].forEach(function (t) {
      var b = el('div', 'stat'); b.appendChild(el('strong', null, t[1])); b.appendChild(el('span', null, t[0])); rates.appendChild(b);
    });
    rates.classList.add('four');
    head.appendChild(rates);
    root.appendChild(head);
    if (!rows.length) { root.appendChild(el('p', 'empty', 'No applications sent yet.')); rejectionPanel(root, a.rejections); return; }

    var funnel = el('div', 'panel');
    funnel.appendChild(el('h2', null, 'How far applications got'));
    funnel.appendChild(el('p', 'note', 'Counts each application at the furthest stage it reached, including ones rejected later.'));
    funnel.appendChild(bars([
      ['Applied', rows.length, ''],
      ['Got a reply', rows.filter(replied).length, ''],
      ['Assessment or further', rows.filter(function (r) { return reachedAtLeast(r, 'assessment'); }).length, 'warn'],
      ['Interview or further', rows.filter(function (r) { return reachedAtLeast(r, 'interview'); }).length, 'good'],
      ['Offer', rows.filter(function (r) { return r.reached === 'offer'; }).length, 'good']
    ], rows.length));
    root.appendChild(funnel);

    var channels = {};
    rows.forEach(function (r) {
      var k = r.via[0] || 'other'; var c = channels[k] || (channels[k] = { applied: 0, replied: 0, interview: 0 });
      c.applied++; if (replied(r)) c.replied++; if (reachedAtLeast(r, 'interview')) c.interview++;
    });
    var ch = el('div', 'panel');
    ch.appendChild(el('h2', null, 'By how you applied'));
    var table = el('table', 'grid');
    var hr = el('tr'); ['', 'Applied', 'Got a reply', 'Interview'].forEach(function (h) { hr.appendChild(el('th', null, h)); }); table.appendChild(hr);
    Object.keys(channels).sort(function (x, y) { return channels[y].applied - channels[x].applied; }).forEach(function (k) {
      var c = channels[k], tr = el('tr');
      [k.charAt(0).toUpperCase() + k.slice(1), String(c.applied), c.replied + ' (' + pct(c.replied / c.applied) + ')', c.interview + ' (' + pct(c.interview / c.applied) + ')'].forEach(function (v) { tr.appendChild(el('td', null, v)); });
      table.appendChild(tr);
    });
    ch.appendChild(table);
    root.appendChild(ch);

    // The same applications by where Scout found them and by the score it gave them.
    var b = a.breakdown;
    if (b) {
      [['By source', 'Where Scout found the job', b.bySource], ['By score', 'The score Scout gave the job', b.byScore]].forEach(function (x) {
        var p = el('div', 'panel'); p.appendChild(el('h2', null, x[0]));
        p.appendChild(callbackTable(x[1], x[2]));
        root.appendChild(p);
      });
      var last = root.lastChild;
      last.appendChild(el('p', 'note', 'A callback is an assessment, an interview or an offer, rejected afterwards or not. The rate leaves out applications from the last ' + b.waitingDays + ' days, which show as Waiting: too early to count against a source.'));
    }

    // Applications sent per week, the last 10 weeks (weeks start on Sunday).
    var weeks = [], start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - start.getDay());
    for (var i = 9; i >= 0; i--) { var w = new Date(start); w.setDate(w.getDate() - 7 * i); weeks.push(w); }
    var perWeek = weeks.map(function (w, i) {
      var end = weeks[i + 1] ? weeks[i + 1].getTime() : Infinity;
      return [day(w.toISOString()), rows.filter(function (r) { var t = Date.parse(r.appliedAt); return t >= w.getTime() && t < end; }).length, ''];
    });
    var wk = el('div', 'panel');
    wk.appendChild(el('h2', null, 'Applications per week'));
    wk.appendChild(bars(perWeek));
    root.appendChild(wk);
    rejectionPanel(root, a.rejections);
    root.appendChild(spendingPanel(a.spending));
  }

  // Applications you picked, then rejected or removed before they were sent. Not the "Rejected" above: that's the company's answer.
  function rejectionPanel(root, r) {
    if (!r || !r.total) return;
    var p = el('div', 'panel');
    p.appendChild(el('h2', null, 'Applications you rejected'));
    p.appendChild(el('p', 'note', r.total + (r.total === 1 ? ' job' : ' jobs') + ' you picked, then decided not to send, by the reason you gave. Not counted as applied, or in the company rejections above.'));
    p.appendChild(bars(r.byReason.map(function (x) { return [x.label, x.jobs, '']; })));
    root.appendChild(p);
  }

  function rate(x) { return x === null ? '–' : pct(x); }
  function numTable(headers, rows) {
    var wrap = el('div', 'table-wrap'), t = el('table', 'grid num'), head = el('tr');
    headers.forEach(function (h) { var th = el('th', null, h); th.scope = 'col'; head.appendChild(th); });
    t.appendChild(head);
    rows.forEach(function (r) { var tr = el('tr'); r.forEach(function (v) { tr.appendChild(el('td', null, String(v))); }); t.appendChild(tr); });
    wrap.appendChild(t); return wrap;
  }
  function callbackTable(title, groups) {
    return numTable([title, 'Applied', 'Callbacks', 'Rate', 'Rejected', 'No reply', 'Waiting'], groups.map(function (g) {
      return [g.label, g.applied, g.callbacks, rate(g.rate), g.rejected, g.noReply, g.waiting];
    }));
  }
  // What Claude calls have cost: scoring, lookups, tailoring, form answers. A local model costs nothing.
  function spendingPanel(s) {
    var p = el('div', 'panel'); p.appendChild(el('h2', null, 'What it costs'));
    if (!s || !s.since) { p.appendChild(el('p', 'note', 'Nothing recorded yet. Costs of Claude calls are recorded from the next run on.')); return p; }
    var line = el('p'); line.appendChild(el('span', 'big', money(s.last30Days))); line.appendChild(document.createTextNode('in the last 30 days'));
    p.appendChild(line);
    var parts = [money(s.total) + ' since ' + s.since.slice(0, 10)];
    if (s.perApplication !== null) parts.push('about ' + money(s.perApplication) + ' per application sent (' + s.applications + ')');
    if (s.perCallback !== null) parts.push(money(s.perCallback) + ' per callback (' + s.callbacks + ')');
    p.appendChild(el('p', 'note', parts.join(', ') + '.'));
    if (s.byPurpose.length) {
      p.appendChild(numTable(['Last 30 days', 'Calls', 'Cost'], s.byPurpose.map(function (x) { return [x.label.charAt(0).toUpperCase() + x.label.slice(1), x.calls, money(x.cost)]; })));
    }
    p.appendChild(el('p', 'note', 'Only Claude is counted: scoring with a local model and the Archiver cost nothing. Per application and per callback include everything, such as scoring jobs you skipped. Estimated from token counts at list prices; your Anthropic console has the exact bill.'));
    return p;
  }

  /*
   * Your sent applications. "applied": the ones still in play, on the main page. "archive" (in Settings):
   * rejected, or nothing new for 30 days, plus picked jobs never sent. Which list each is in is worked
   * out by the server every time, so setting a stage moves it straight across.
   */
  function renderApplications(root, which) {
    var a = ui.apps;
    if (!a) { root.appendChild(el('p', 'empty', 'Loading…')); return; }
    var applied = which === 'applied';
    var rows = a.rows.filter(function (r) { return applied ? !r.archived : r.archived; });
    var filterKey = applied ? 'appliedFilter' : 'archiveFilter';
    var current = ui[filterKey] || 'all';
    var head = el('div', 'panel');
    if (applied) head.appendChild(archiverBar(a));
    else head.appendChild(el('p', 'note', 'Applications you sent here, set to Rejected yourself, or applied to over ' + a.archiveAfterDays + ' days ago, and jobs you picked but never sent. Back to Applied returns one to the main page.'));
    var chips = el('div', 'row');
    var filters = [['all', 'All', rows.length]].concat(['awaiting', 'viewed', 'assessment', 'interview', 'offer', 'rejected'].map(function (k) {
      return [k, STAGE[k][0], rows.filter(function (r) { return r.stage === k; }).length];
    }));
    if (!applied) filters.push(['not_sent', 'Not sent', a.notSent.length]);
    filters.forEach(function (f) {
      if (f[0] !== 'all' && !f[2]) return;
      chips.appendChild(btn(f[1] + ' ' + f[2], 'small' + (current === f[0] ? ' primary' : ''), function () { ui[filterKey] = f[0]; render(); }));
    });
    head.appendChild(chips);
    var todo = applied ? rows.filter(function (r) { return r.action && r.stage !== 'rejected'; }) : [];
    if (todo.length) {
      head.appendChild(el('h3', null, 'To do'));
      var tl = el('ul'); todo.forEach(function (r) { tl.appendChild(el('li', null, r.company + ': ' + r.action)); }); head.appendChild(tl);
    }
    root.appendChild(head);
    if (!applied && current === 'not_sent') {
      root.appendChild(el('p', 'note', 'Picked or tailored, never sent, and unchanged for two weeks. Restore one to pick it up where it was.'));
      if (!a.notSent.length) root.appendChild(el('p', 'empty', 'Nothing here.'));
      a.notSent.forEach(function (j) {
        var card = el('div', 'panel app');
        var line = el('div', 'row'); line.style.marginTop = '0'; line.style.alignItems = 'baseline';
        line.appendChild(el('strong', null, j.company + ' — ' + j.title));
        line.appendChild(el('span', 'spacer'));
        line.appendChild(el('span', 'tag', 'Not sent'));
        card.appendChild(line);
        card.appendChild(el('p', 'meta', 'Archived ' + day(j.archivedAt) + (j.score !== null && j.score !== undefined ? ' · score ' + j.score : '')));
        var r = el('div', 'row');
        if (j.docs) docLinks(j.docs.jobId, j.docs).forEach(function (n) { r.appendChild(n); });
        r.appendChild(btn('Restore', 'small', function () { post('restore', { id: j.id }).then(function () { toast('#' + j.id + ' is back where it was.'); loadApps(); }, fail); }));
        card.appendChild(r);
        root.appendChild(card);
      });
      return;
    }
    var shown = rows.filter(function (r) { return current === 'all' || r.stage === current; });
    if (!shown.length) {
      root.appendChild(el('p', 'empty', rows.length ? 'Nothing here.' : applied ? 'No applications in play. Sent ones appear here, and move to the Archive in Settings ' + a.archiveAfterDays + ' days after you applied, when you set them to Rejected, or with Send to archive.' : 'Nothing archived yet.'));
    }
    shown.forEach(function (r) {
      var card = el('div', 'panel app');
      var line = el('div', 'row'); line.style.marginTop = '0'; line.style.alignItems = 'baseline';
      var name = el('strong', null, r.company + (r.title ? ' — ' + r.title : ''));
      if (r.url) { var ln = link(r.url, null, ''); ln.appendChild(name); line.appendChild(ln); } else line.appendChild(name);
      line.appendChild(el('span', 'spacer'));
      var st = STAGE[r.stage];
      line.appendChild(el('span', 'tag ' + st[1], st[0] + (r.stage === 'rejected' && reachedAtLeast(r, 'assessment') ? ' after ' + STAGE[r.reached][0].toLowerCase() : '')));
      card.appendChild(line);
      card.appendChild(el('p', 'meta', 'Applied ' + day(r.appliedAt) + ' via ' + r.via.join(' and ') + (r.lastReplyAt ? ' · last reply ' + day(r.lastReplyAt) : '')));
      if (r.action && r.stage !== 'rejected') card.appendChild(el('p', 'note todo', 'To do: ' + r.action));
      // The site's confirmation, and anything Claude wrote in your name.
      if (r.sent && r.sent.confirmation) card.appendChild(el('p', 'note', 'Sent ' + time(r.sent.at) + ': ' + r.sent.confirmation));
      var tools = el('div', 'row');
      if (r.docs) docLinks(r.docs.jobId, r.docs).forEach(function (n) { tools.appendChild(n); });
      tools.appendChild(el('span', 'spacer'));
      tools.appendChild(btn(applied ? 'Send to archive' : 'Back to Applied', 'small', function () {
        post('archiveApplication', { id: r.jobIds[0], archive: applied }).then(function () {
          toast(applied ? r.company + ' is in the Archive in Settings.' : r.company + ' is back in Applied.'); loadApps();
        }, fail);
      }));
      tools.appendChild(stageSelect(r.jobIds[0], { stage: r.stage, manual: r.manual }));
      card.appendChild(tools);
      if (r.sent && r.sent.modelAnswers.length) {
        var box = keep(el('details'), 'answers-' + r.jobIds[0]);
        box.appendChild(el('summary', 'hint', 'Answers Claude wrote on the form (' + r.sent.modelAnswers.length + ')'));
        var al = el('ul');
        r.sent.modelAnswers.forEach(function (x) { al.appendChild(el('li', null, x.label + ' (' + x.kind + '): ' + x.value)); });
        box.appendChild(al); card.appendChild(box);
      }
      var answers = r.replies.filter(function (x) { return x.kind !== 'confirmation'; });
      if (answers.length) {
        var det = keep(el('details'), 'app' + r.jobIds[0]);
        det.appendChild(el('summary', 'hint', answers.length + (answers.length === 1 ? ' reply' : ' replies')));
        var ul = el('ul');
        answers.forEach(function (x) { ul.appendChild(el('li', null, day(x.receivedAt) + ' · ' + (KIND[x.kind] || x.kind) + ': ' + (x.summary || x.subject))); });
        det.appendChild(ul); card.appendChild(det);
      }
      root.appendChild(card);
    });
    if (applied && a.unmatched.length) {
      var um = keep(el('details', 'panel'), 'unmatched');
      um.appendChild(el('summary', null, a.unmatched.length + ' replies the Archiver couldn’t match to an application'));
      var ul2 = el('ul');
      a.unmatched.forEach(function (x) { ul2.appendChild(el('li', null, day(x.receivedAt) + ' · ' + (KIND[x.kind] || x.kind) + ' · ' + x.from + ': ' + (x.summary || x.subject))); });
      um.appendChild(ul2); root.appendChild(um);
    }
  }

  // ------------------------------------------------------------ your CV
  function loadCv() { fetch('/api/cv').then(function (r) { return r.json(); }).then(function (c) { ui.cv = c; render(); }); }

  function cvBody(cv, contact) {
    var box = el('div');
    box.appendChild(el('h2', null, cv.name || '(no name)'));
    var who = [cv.headline, cv.location, contact && contact.email, contact && contact.phone].filter(Boolean).join(' · ');
    if (who) box.appendChild(el('p', 'meta', who));
    var links = Object.keys(cv.links || {});
    if (links.length) { var lt = el('div', 'tags'); links.forEach(function (k) { lt.appendChild(link(cv.links[k], 'tag', k + ' ↗')); }); box.appendChild(lt); }
    if (cv.summary) { box.appendChild(el('h3', null, 'Summary')); box.appendChild(el('p', null, cv.summary)); }
    if (cv.experience.length) {
      box.appendChild(el('h3', null, 'Experience'));
      cv.experience.forEach(function (e) {
        var r = el('div', 'role'); r.appendChild(el('strong', null, e.role + ', ' + e.company));
        r.appendChild(el('span', 'hint', '  ' + [e.start, e.end || 'present'].filter(Boolean).join(' – ')));
        var ul = el('ul'); e.highlights.forEach(function (h) { ul.appendChild(el('li', null, h.text)); }); r.appendChild(ul); box.appendChild(r);
      });
    }
    if (cv.projects.length) {
      box.appendChild(el('h3', null, 'Projects'));
      cv.projects.forEach(function (p) {
        var r = el('div', 'role'); r.appendChild(el('strong', null, p.name)); if (p.stack.length) r.appendChild(el('span', 'hint', '  ' + p.stack.join(', ')));
        var ul = el('ul'); p.highlights.forEach(function (h) { ul.appendChild(el('li', null, h.text)); }); r.appendChild(ul); box.appendChild(r);
      });
    }
    if (cv.skills.length) { box.appendChild(el('h3', null, 'Skills')); var su = el('ul'); cv.skills.forEach(function (s) { su.appendChild(el('li', null, s.category + ': ' + s.items.join(', '))); }); box.appendChild(su); }
    if (cv.education.length) { box.appendChild(el('h3', null, 'Education')); var eu = el('ul'); cv.education.forEach(function (e) { eu.appendChild(el('li', null, [e.degree, e.institution, e.year].filter(Boolean).join(', '))); }); box.appendChild(eu); }
    if (cv.languages.length) { box.appendChild(el('h3', null, 'Languages')); box.appendChild(el('p', null, cv.languages.map(function (l) { return l.language + (l.level ? ' (' + l.level + ')' : ''); }).join(', '))); }
    return box;
  }

  // How the CV itself reads, by the rules the Tailor's bullets are held to. Reports only.
  function cvAudit(a) {
    var p = el('div', 'panel');
    p.appendChild(el('h2', null, 'CV check'));
    var todo = a.wording.length + a.skills.length + a.general.length;
    p.appendChild(el('p', 'note', a.withNumber + ' of ' + a.highlights + ' highlights state a number. ' +
      (todo ? todo + ' thing(s) worth fixing below. ' : 'The wording and the skills list follow the rules. ') +
      "The Tailor only rewords what is in your CV and never adds a figure, so a fix here reaches every CV it writes. Edit " + (ui.cv ? ui.cv.path : 'your CV file') + ", then reload."));
    if (a.general.length) { var g = el('ul', 'flags'); a.general.forEach(function (x) { g.appendChild(el('li', null, x)); }); p.appendChild(g); }
    function findings(key, title, list) {
      if (!list.length) return;
      var d = keep(el('details'), key);
      d.appendChild(el('summary', null, title + ' (' + list.length + ')'));
      var ul = el('ul', 'audit');
      list.forEach(function (f) {
        var li = el('li');
        li.appendChild(el('div', null, f.text));
        li.appendChild(el('div', 'hint', f.entry + ' · ' + f.id));
        f.problems.forEach(function (x) { li.appendChild(el('div', 'audit-why', '→ ' + x)); });
        ul.appendChild(li);
      });
      d.appendChild(ul); p.appendChild(d);
    }
    findings('audit-wording', 'Wording', a.wording);
    if (a.skills.length) {
      var d = keep(el('details'), 'audit-skills');
      d.appendChild(el('summary', null, 'Skills (' + a.skills.length + ')'));
      var ul = el('ul', 'audit');
      var unshown = [];
      a.skills.forEach(function (s) {
        if (s.kind === 'unshown') { unshown.push(s.skill); return; }
        var li = el('li'); li.appendChild(el('strong', null, s.skill)); li.appendChild(el('span', 'hint', '  ' + s.category));
        li.appendChild(el('div', 'audit-why', '→ ' + s.problem)); ul.appendChild(li);
      });
      if (unshown.length) {
        var li = el('li'); li.appendChild(el('strong', null, unshown.join(', ')));
        li.appendChild(el('div', 'audit-why', '→ no highlight or project mentions ' + (unshown.length === 1 ? 'it' : 'these') + ': add one that does, or a reader has only the word to go on'));
        ul.appendChild(li);
      }
      d.appendChild(ul); p.appendChild(d);
    }
    findings('audit-numbers', 'Highlights with no number: add a real figure if you have one', a.noNumber);
    return p;
  }

  function renderCv(root) {
    var up = el('div', 'panel');
    up.appendChild(el('h2', null, 'Upload your CV'));
    up.appendChild(el('p', 'note', 'A PDF or Word (.docx) file. Claude turns it into the CV the agents work from, keeping your own wording, and you check the result before it is saved. About 3–6¢ per upload.'));
    var row = el('div', 'row');
    var input = el('input'); input.type = 'file'; input.accept = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    input.setAttribute('aria-label', 'CV file');
    row.appendChild(input);
    var go = btn(ui.cvBusy ? 'Reading your CV…' : 'Upload CV', 'primary', function () {
      var f = input.files && input.files[0];
      if (!f) return toast('Choose a PDF or Word file first.');
      if (f.size > 10 * 1024 * 1024) return toast('That file is over 10 MB.');
      var reader = new FileReader();
      reader.onload = function () {
        ui.cvBusy = true; ui.cvPreview = null; render();
        var data = String(reader.result).split(',')[1];
        fetch('/api/cvParse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: f.name, data: data }) })
          .then(function (r) { return r.json().then(function (x) { if (!r.ok) throw new Error(x.error || r.status); return x; }); })
          .then(function (x) { ui.cvPreview = x; }, fail)
          .finally(function () { ui.cvBusy = false; render(); });
      };
      reader.readAsDataURL(f);
    });
    go.disabled = ui.cvBusy;
    row.appendChild(go);
    if (ui.cvBusy) row.appendChild(working('This takes up to a minute'));
    up.appendChild(row);
    root.appendChild(up);

    if (ui.cvPreview) {
      var pv = el('div', 'panel');
      pv.appendChild(el('p', 'note', 'Check this before saving: it replaces the CV the agents use (the current one is kept as a backup). Converted for about $' + ui.cvPreview.cost.toFixed(2) + '.'));
      if (ui.cvPreview.warnings.length) {
        var ul = el('ul', 'flags'); ui.cvPreview.warnings.forEach(function (w) { ul.appendChild(el('li', null, w)); }); pv.appendChild(ul);
      }
      pv.appendChild(cvBody(ui.cvPreview.cv, ui.cvPreview.contact));
      // Links are often clickable words with no visible address: let them be filled in here.
      pv.appendChild(el('h3', null, 'Links'));
      var linkRow = el('div', 'row');
      [['linkedin', 'LinkedIn URL'], ['github', 'GitHub URL'], ['website', 'Website or portfolio']].forEach(function (f) {
        var inp = el('input'); inp.type = 'url'; inp.placeholder = f[1]; inp.setAttribute('aria-label', f[1]);
        inp.value = ui.cvPreview.cv.links[f[0]] || '';
        inp.style.cssText = 'flex:1;min-width:200px;font:inherit;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:var(--card);color:var(--text)';
        inp.addEventListener('input', function () { if (inp.value.trim()) ui.cvPreview.cv.links[f[0]] = inp.value.trim(); else delete ui.cvPreview.cv.links[f[0]]; });
        linkRow.appendChild(inp);
      });
      pv.appendChild(linkRow);
      var raw = keep(el('details'), 'cv-json'); raw.appendChild(el('summary', null, 'The JSON that will be saved')); raw.appendChild(el('div', 'pre', JSON.stringify(ui.cvPreview.cv, null, 2))); pv.appendChild(raw);
      var act = el('div', 'row');
      act.appendChild(btn('Save as my CV', 'primary', function () {
        post('cvSave', { cv: ui.cvPreview.cv, contact: ui.cvPreview.contact }).then(function (r) {
          ui.cvPreview = null; loadCv(); toast('Saved.' + (r.backup ? ' The previous CV is kept as a backup.' : ''));
        }, fail);
      }));
      act.appendChild(btn('Discard', '', function () { ui.cvPreview = null; render(); }));
      pv.appendChild(act);
      root.appendChild(pv);
    }

    var cur = el('div', 'panel');
    if (!ui.cv) cur.appendChild(el('p', 'note', 'Loading your current CV…'));
    else if (!ui.cv.exists) cur.appendChild(el('p', 'note', 'No CV yet: upload one above.'));
    else {
      cur.appendChild(el('p', 'note', 'Your current CV (' + ui.cv.path + ')' + (ui.cv.todos ? ': ' + ui.cv.todos + ' TODO(s) still to fill in' : '')));
      cur.appendChild(cvBody(ui.cv.cv, ui.cv.contact));
    }
    if (ui.cv && ui.cv.exists && ui.cv.audit && ui.cv.audit.highlights) root.appendChild(cvAudit(ui.cv.audit));
    root.appendChild(cur);
  }

  // ------------------------------------------------------------ settings
  var SECTIONS = [['set-shortlist', 'Shortlist'], ['set-sending', 'Sending'], ['set-cv', 'Your CV'], ['set-certs', 'Certificates'], ['set-archive', 'Archive']];
  function sectionTitle(root, id, text) { var h = el('h2', 'settings-h', text); h.id = id; root.appendChild(h); }

  function renderSettings(root, d) {
    var nav = el('nav', 'settings-nav');
    SECTIONS.forEach(function (x) { nav.appendChild(btn(x[1], 'small', function () { var t = $(x[0]); if (t) t.scrollIntoView({ behavior: 'smooth' }); })); });
    root.appendChild(nav);
    sectionTitle(root, 'set-shortlist', 'Shortlist'); renderCutoff(root, d);
    sectionTitle(root, 'set-sending', 'Sending'); renderReviewSwitch(root, d);
    sectionTitle(root, 'set-cv', 'Your CV'); renderCv(root);
    sectionTitle(root, 'set-certs', 'Certificates'); renderCertificates(root);
    sectionTitle(root, 'set-archive', 'Archive'); renderApplications(root, 'archive');
  }

  // Validated here for a quick answer, and again by the server, which has the final say.
  function scoreOk(v) { return /^\d{1,3}$/.test(String(v)) && Number(v) >= 0 && Number(v) <= 100; }

  function renderCutoff(root, d) {
    var saved = d.shortlistCutoff;
    var draft = ui.cutoff || { threshold: String(saved.threshold), partial: saved.partialThreshold === null ? '' : String(saved.partialThreshold) };
    var p = el('div', 'panel');
    p.appendChild(el('p', 'note', 'Scout scores every job from 0 to 100 for how well it fits your CV and preferences: 75 and up is a strong fit, 65 good, 55 a stretch. Jobs at or above the minimum go on your Shortlist; the rest wait under Below cutoff. Jobs you add yourself always stay on it.'));

    var f1 = el('div', 'field');
    var l1 = el('label', null, 'Minimum score'); l1.htmlFor = 'cutRange'; f1.appendChild(l1);
    var row = el('div', 'slider');
    var range = el('input'); range.type = 'range'; range.id = 'cutRange'; range.min = '0'; range.max = '100'; range.step = '1';
    range.value = scoreOk(draft.threshold) ? draft.threshold : String(saved.threshold);
    var num = el('input'); num.type = 'number'; num.min = '0'; num.max = '100'; num.step = '1'; num.value = draft.threshold; num.setAttribute('aria-label', 'Minimum score');
    function edit(threshold, partial) { ui.cutoff = { threshold: threshold, partial: partial }; }
    range.addEventListener('input', function () { num.value = range.value; edit(range.value, draft.partial); draft.threshold = range.value; check(); });
    num.addEventListener('input', function () { if (scoreOk(num.value)) range.value = num.value; edit(num.value, draft.partial); draft.threshold = num.value; check(); });
    row.appendChild(range); row.appendChild(num); f1.appendChild(row);
    p.appendChild(f1);

    var f2 = el('div', 'field');
    var l2 = el('label', null, 'Minimum for job alerts known only by their title'); l2.htmlFor = 'cutPartial'; f2.appendChild(l2);
    var partial = el('input'); partial.type = 'number'; partial.id = 'cutPartial'; partial.min = '0'; partial.max = '100'; partial.step = '1'; partial.placeholder = 'Same as above';
    partial.value = draft.partial;
    partial.addEventListener('input', function () { edit(draft.threshold, partial.value); draft.partial = partial.value; check(); });
    f2.appendChild(partial);
    f2.appendChild(el('span', 'hint', 'Scored on a title alone, these score lower; leave empty to use the minimum above.'));
    p.appendChild(f2);

    var msg = el('p', 'add-error'); msg.hidden = true; p.appendChild(msg);
    var act = el('div', 'row');
    var save = btn('Save', 'primary small', function () {
      var body = { threshold: Number(draft.threshold), partialThreshold: draft.partial === '' ? null : Number(draft.partial) };
      post('shortlistCutoff', body).then(function (r) {
        ui.cutoff = null;
        toast('Saved: minimum score ' + r.threshold + '. ' + (r.up || r.down ? r.up + ' job(s) moved onto your shortlist, ' + r.down + ' off it.' : 'Your shortlist already matches it.'));
      }, function (e) { msg.textContent = e.message; msg.hidden = false; });
    });
    var reset = btn('Undo changes', 'small', function () { ui.cutoff = null; render(); });
    function check() {
      var problem = !scoreOk(draft.threshold) ? 'The minimum score must be a whole number from 0 to 100.'
        : draft.partial !== '' && !scoreOk(draft.partial) ? 'The minimum for job alerts must be a whole number from 0 to 100, or empty.' : '';
      msg.textContent = problem; msg.hidden = !problem;
      var changed = draft.threshold !== String(saved.threshold) || draft.partial !== (saved.partialThreshold === null ? '' : String(saved.partialThreshold));
      save.disabled = Boolean(problem) || !changed; reset.disabled = !changed;
    }
    act.appendChild(save); act.appendChild(reset); p.appendChild(act);
    check();
    root.appendChild(p);
  }

  function renderReviewSwitch(root, d) {
    var p = el('div', 'panel');
    var lab = el('label', 'switch'); lab.title = 'When off, tailored applications go straight to the Submitter';
    var input = el('input'); input.type = 'checkbox'; input.setAttribute('role', 'switch'); input.checked = d.requireApproval;
    input.addEventListener('change', function () {
      var on = input.checked;
      // Shown right away, so the redraw while saving doesn't flip the switch back.
      if (ui.data) ui.data.requireApproval = on;
      post('settings', { requireApproval: on }).then(function () {
        toast(on ? 'Review is on: tailored applications wait for you in Ready to send.' : 'Review is off: tailored applications go straight to the Submitter (' + $('mode').value + ' mode). Ones with unverified claims still wait for you.');
      }, fail);
    });
    lab.appendChild(input); lab.appendChild(document.createTextNode(' Review before sending'));
    p.appendChild(lab);
    p.appendChild(el('p', 'note', 'On: tailored applications wait for your approval in Ready to send. Off: they go straight to the Submitter; any with claims the fact-check could not verify still wait for you.'));
    root.appendChild(p);
  }

  var CERT_EXT = /\.(pdf|png|jpe?g)$/i;
  var CERT_MAX = 5 * 1024 * 1024;
  function size(n) { return n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1024 / 1024).toFixed(1) + ' MB'; }

  function renderCertificates(root) {
    var p = el('div', 'panel');
    p.appendChild(el('p', 'note', 'Certificates you hold. The Tailor may list the ones relevant to a job on your CV, using the title you give here, and the Submitter attaches them only when an application form has a field for certificates. PDF, PNG or JPG, up to 5 MB each.'));
    var certs = ui.cv ? ui.cv.certificates || [] : null;
    var list = el('div');
    if (!certs) list.appendChild(el('p', 'note', 'Loading…'));
    else if (!certs.length) list.appendChild(el('p', 'note', 'No certificates yet.'));
    else certs.forEach(function (c) {
      var row = el('div', 'cert');
      row.appendChild(el('strong', null, c.title));
      var meta = [c.issuer, c.year].filter(Boolean).join(' · ');
      if (meta) row.appendChild(el('span', 'hint', meta));
      row.appendChild(el('span', 'hint', c.type.toUpperCase() + ', ' + size(c.size) + ', added ' + day(c.uploadedAt)));
      row.appendChild(el('span', 'spacer'));
      row.appendChild(link('/certificates/' + encodeURIComponent(c.id), 'tag', 'View ↗'));
      row.appendChild(btn('Remove', 'small danger', function () {
        if (!confirm('Remove "' + c.title + '"? The file is deleted.')) return;
        post('certificateRemove', { id: c.id }).then(function () { toast('Removed.'); loadCv(); }, fail);
      }));
      list.appendChild(row);
    });
    p.appendChild(list);

    p.appendChild(el('h3', null, 'Add a certificate'));
    var c = ui.cert;
    var fileField = el('div', 'field');
    var input = el('input'); input.type = 'file'; input.accept = '.pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg'; input.setAttribute('aria-label', 'Certificate file');
    input.addEventListener('change', function () {
      var f = input.files && input.files[0];
      ui.certError = '';
      if (!f) { c.file = null; return render(); }
      if (!CERT_EXT.test(f.name)) { c.file = null; ui.certError = 'Choose a PDF, PNG or JPG file.'; return render(); }
      if (f.size > CERT_MAX) { c.file = null; ui.certError = 'That file is over 5 MB.'; return render(); }
      var reader = new FileReader();
      reader.onload = function () {
        // Read now: the page redraws every few seconds, which would empty the file picker.
        c.file = { name: f.name, size: f.size, data: String(reader.result).split(',')[1] };
        if (!c.title) c.title = f.name.replace(CERT_EXT, '').replace(/[_-]+/g, ' ').trim();
        render();
      };
      reader.readAsDataURL(f);
    });
    fileField.appendChild(input);
    if (c.file) fileField.appendChild(el('span', 'hint', 'Chosen: ' + c.file.name + ' (' + size(c.file.size) + ')'));
    p.appendChild(fileField);
    [['title', 'Title, as it should read on your CV', 'e.g. AWS Certified Developer – Associate'], ['issuer', 'Issued by (optional)', 'e.g. Amazon Web Services'], ['year', 'Year (optional)', 'e.g. 2024']].forEach(function (x) {
      var f = el('div', 'field');
      var lab = el('label', null, x[1]); lab.htmlFor = 'cert-' + x[0]; f.appendChild(lab);
      var inp = el('input'); inp.type = 'text'; inp.id = 'cert-' + x[0]; inp.placeholder = x[2]; inp.value = c[x[0]];
      inp.maxLength = x[0] === 'year' ? 4 : 200;
      inp.addEventListener('input', function () { c[x[0]] = inp.value; });
      f.appendChild(inp); p.appendChild(f);
    });
    if (ui.certError) p.appendChild(el('p', 'add-error', ui.certError));
    var act = el('div', 'row');
    var add = btn(ui.certBusy ? 'Adding…' : 'Add certificate', 'primary small', function () {
      if (!c.file) { ui.certError = 'Choose the certificate file first.'; return render(); }
      if (!c.title.trim()) { ui.certError = "Give the certificate's title, as it should read on your CV."; return render(); }
      if (c.year.trim() && !/^(19|20)\d{2}$/.test(c.year.trim())) { ui.certError = 'The year should look like 2024.'; return render(); }
      ui.certBusy = true; ui.certError = '';
      post('certificateAdd', { name: c.file.name, data: c.file.data, title: c.title, issuer: c.issuer, year: c.year }).then(function () {
        ui.cert = { title: '', issuer: '', year: '', file: null }; toast('Certificate added.'); loadCv();
      }, function (e) { ui.certError = e.message; }).finally(function () { ui.certBusy = false; render(); });
    });
    add.disabled = ui.certBusy || (certs && certs.length >= 20);
    act.appendChild(add);
    if (certs && certs.length >= 20) act.appendChild(el('span', 'hint', 'You have the maximum of 20: remove one to add another.'));
    p.appendChild(act);
    root.appendChild(p);
  }

  // ------------------------------------------------------------ phone access (shown on the Mac only)
  var phoneOpen = false;
  fetch('/api/phone').then(function (r) { if (r.ok) $('phoneBtn').hidden = false; }, function () {});
  $('phoneBtn').addEventListener('click', function () {
    phoneOpen = !phoneOpen;
    var box = $('phone'); box.textContent = '';
    if (!phoneOpen) return;
    fetch('/api/phone').then(function (r) { return r.json(); }).then(function (p) {
      var panel = el('div', 'panel');
      panel.appendChild(el('h2', null, 'Use this page on your phone'));
      if (!p.enabled) {
        panel.appendChild(el('p', 'note', 'Phone access is off: right now the page only answers this Mac. To turn it on, add REVIEW_REMOTE=true to .env and restart the page (npm run review). Then scan the code that appears here with your phone.'));
        panel.appendChild(el('p', 'note', 'To use it away from home, install Tailscale (free) on this Mac and your phone, signed in to the same account.'));
      } else if (!p.links.length) {
        panel.appendChild(el('p', 'note', 'This Mac has no network address right now: connect to Wi-Fi or Tailscale.'));
      } else {
        var wrap = el('div', 'phone');
        if (p.qr) { var qr = el('div', 'qr'); qr.innerHTML = p.qr; qr.setAttribute('aria-label', 'QR code for ' + p.links[0].via); wrap.appendChild(qr); }
        var info = el('div');
        info.appendChild(el('p', 'note', 'Scan with your phone camera once; the phone then remembers the key. The link contains a secret key: anyone with it can use this page, so do not share it.'));
        p.links.forEach(function (l) { var row = el('p'); row.appendChild(el('strong', null, l.via + ': ')); row.appendChild(el('code', null, l.url)); info.appendChild(row); });
        info.appendChild(el('p', 'note', 'Your Mac has to be awake with this page running. From the phone, use Auto mode: Assist opens the form on the Mac.'));
        wrap.appendChild(info);
        panel.appendChild(wrap);
      }
      panel.appendChild(btn('Close', 'small', function () { phoneOpen = false; box.textContent = ''; }));
      box.appendChild(panel);
    });
  });

  // ------------------------------------------------------------ add a job yourself
  var adding = false;
  var WHERE = { shortlisted: 'on your Shortlist', selected: 'in Tailoring', tailor_error: 'in Tailoring', tailored: 'in Ready to send', approved: 'in Sending', needs_manual: 'in Sending', failed: 'in Sending', submitted: 'already sent' };
  function addState() {
    var has = $('addDesc').value.trim().length > 0;
    $('addNote').textContent = has
      ? "Your description is what gets scored and tailored from. The link is only where the Submitter applies: it isn't opened now. A cent or two to read which job it is."
      : "The posting is read off the page at this link (a few cents), then scored onto your shortlist, or sent straight to the Tailor without scoring. Use the job's own page: LinkedIn, Indeed and Glassdoor can't be read, so open the job there, click Apply, and paste the page you land on.";
    var row = $('addButtons'); row.textContent = '';
    if (adding) { row.appendChild(working(has ? 'Reading the description…' : 'Opening the page and reading the posting…')); return; }
    row.appendChild(btn(has ? 'Score it' : 'Add and score', 'primary', function () { submitAdd('score'); }));
    row.appendChild(btn('Send straight to Tailor', '', function () { submitAdd('tailor'); }));
    row.appendChild(btn('Cancel', '', function () { $('addDlg').close(); }));
  }
  // Shown in the dialog: a toast would sit behind its backdrop.
  function addError(msg) { $('addError').textContent = msg || ''; $('addError').hidden = !msg; }
  function submitAdd(next) {
    var url = $('addUrl').value.trim();
    if (!url || !$('addUrl').checkValidity()) { $('addUrl').focus(); return addError("Paste the job's full link, starting with https://"); }
    addError(''); adding = true; $('addUrl').disabled = true; $('addDesc').disabled = true; addState();
    post('addJob', { url: url, description: $('addDesc').value, next: next, mode: $('mode').value }).then(function (r) {
      var cost = r.cost ? ' ($' + r.cost.toFixed(2) + ')' : '';
      if (!r.ok) return addError('Not added: ' + r.reason + (r.existing ? ', ' + (WHERE[r.existing.status] || r.existing.status) : '') + '.' + cost);
      $('addDlg').close(); $('addUrl').value = ''; $('addDesc').value = '';
      var what = '#' + r.id + ' ' + r.company + ' — ' + r.title;
      if (r.referral) cost += '. Its referral link is off: tick it on the card to use it';
      if (r.next === 'tailor') { ui.tab = 'tailoring'; toast('Added ' + what + ': tailoring it now' + cost + '.'); }
      else if (r.score !== null) { ui.tab = 'shortlist'; toast('Added ' + what + ' to your shortlist, score ' + r.score + cost + '.'); }
      else toast('Added ' + what + ', but scoring failed (' + (r.scoreError || 'unknown error') + '): Scout scores it on its next run' + cost + '.');
    }, function (e) { addError('Failed: ' + e.message); }).finally(function () { adding = false; $('addUrl').disabled = false; $('addDesc').disabled = false; addState(); render(); });
  }
  $('add').addEventListener('click', function () { addError(''); addState(); $('addDlg').showModal(); $('addUrl').focus(); });
  $('addDesc').addEventListener('input', function () { addError(''); addState(); });
  $('addUrl').addEventListener('input', function () { addError(''); });
  // Escape doesn't close it mid-request: the answer would have nowhere to show.
  $('addDlg').addEventListener('cancel', function (e) { if (adding) e.preventDefault(); });

  // Without a CV, clicking the greyed-out button takes you to where you upload one.
  $('runWrap').addEventListener('click', function () {
    if (ui.data && !(ui.data.cv && ui.data.cv.ready)) { ui.tab = 'settings'; loadCv(); loadApps(); render(); toast('Please upload a CV first.'); }
  });

  $('run').addEventListener('click', function () {
    post('run', { mode: $('mode').value }).then(function (r) {
      ui.tab = 'shortlist';
      toast((r.via === 'pipeline' ? 'Pipeline run started. ' : 'Scout started. ') + 'Matches appear here as they are scored.');
    }, fail);
  });
  refresh(true);
})();
</script>
</body>
</html>`;
