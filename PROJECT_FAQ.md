# Job Agents: Project FAQ

## Overview

Job Agents (repository: job-search-agent-wf) is a job search pipeline built from four AI agents that share one SQLite database, coordinated through a local web page called the review page. Job Agents is designed for an individual job seeker who runs it on their own computer; the scheduling and local-model instructions target macOS.

- Scout collects postings from company job boards and job-alert emails, filters and deduplicates them, and asks Claude to score each one against the user's CV.
- Tailor writes a CV and cover letter for each job the user picks, then fact-checks every reworded claim against the user's own CV.
- Submitter fills in application forms, either with the user clicking Submit or automatically within limits the user sets.
- Archiver reads the user's email every hour with a local model and files each reply (rejection, assessment, interview, offer) under its application.

The main stack is TypeScript on Node.js 22 or later, SQLite (better-sqlite3), the Anthropic SDK for Claude, Ollama for local models, playwright-core driving Google Chrome for PDF rendering and form filling, Zod for schemas, and optional LangGraph graphs viewable in LangGraph Studio. Tests use the built-in node:test runner.

## Status

Job Agents has no published release. The repository has no Git tags, no GitHub releases, no CHANGELOG and no CI workflow files. package.json sets the version to 0.1.0 and marks the package as private, so it is not published to npm. The review page is a local server that listens on 127.0.0.1, port 4100 by default.

A user runs Job Agents from source. The README's quick start requires Node.js 22 or later, Google Chrome and an Anthropic API key: run `npm ci`, then `npm run scout -- init`, add the API key to `.env`, and open the review page with `npm run review`. Tests and type checks run locally with `npm test` and `npm run typecheck`.

Job Agents also has a demo mode that runs the review page on fictional data, with every Claude answer written in advance. It can run locally or be deployed on Render's free plan with the included `render.yaml` and `Dockerfile`. No public address of a running demo is documented.

The README states that the Submitter has completed real Greenhouse applications, while other applicant tracking systems were tested only against local look-alike pages. Scheduled runs through `npm run schedule` use launchd and are macOS only; on other systems the README suggests the built-in `watch` command, cron or Task Scheduler.

## External services and integrations

Job Agents connects to the following services, based on its code, dependencies and environment variable names:

- Anthropic Claude API (Anthropic SDK): scoring, tailoring, fact-checking, form answers and CV import. Required for those features; `run --no-score` works without it.
- Claude advisor tool (beta): a stronger model consulted on borderline scores. Optional; can be turned off.
- Claude Message Batches API: half-price batch scoring. Optional.
- Claude server-side web search and web fetch tools: look up full postings for alert-email jobs, with LinkedIn, Indeed, Glassdoor and ZipRecruiter blocked. Optional and capped per run.
- Claude server-side web search for companies hiring through Comeet, whose public pages are then read directly. Optional; about once a day.
- Ollama (local, default 127.0.0.1): required for the Archiver; optional for scoring.
- IMAP mailbox (default Gmail, app password): job alerts, application confirmations, emailed security codes and Archiver replies. Optional, but required for the Archiver.
- Public job-board APIs: Greenhouse, Lever, Ashby, Workable, Comeet, Workday, SmartRecruiters, Remotive and Jobicy. Each is optional and used only when configured as a source.
- Public LinkedIn job pages: closed-job checks. Optional.
- Company application pages: opened in local Chrome.
- LangGraph dev server (local) and LangGraph Studio: optional run viewer.
- Render: optional hosting for the demo.
- Tailscale: optional, for phone access to the review page.

Job Agents does not connect to or expose any MCP servers, uses no OAuth provider, and contains no third-party telemetry or analytics; model usage is recorded only in the local database.

## How AI was used in development

Job Agents was built with AI assistance at every stage, under my direction. I started with research, using AI to explore possible approaches and tools. Based on that research I chose the build path and designed a roadmap and phased build plan together with AI. I chose a local model for reading email to save tokens: checking emails for keywords and keeping track of them does not need a high-level model, a smaller one that costs nothing handles it just as well, and processing time does not matter because it runs as a background service. Development started only after I approved the plan. Claude Code then generated the code phase by phase, with each phase broken into many small parts so every change stayed small and reviewable. Throughout development I directed the work and tested each change manually. I configured Claude Code to always explain the reasoning behind every change, and I read its full explanation for each one. I never paste API keys, tokens or other secrets into any AI tool, and the code I work on with AI contains no credentials.

## Known limitations

Job Agents has the following limitations, as stated in its README:

- Live coverage is thin. The Submitter has completed real Greenhouse applications, but other applicant tracking systems were tested only against local look-alike pages.
- The PDF text check uses one parser (pdf.js); an employer's system may read a file differently, especially right-to-left text.
- The eval cases are small and hand-labelled (38 to 58 cases per suite): suitable for catching regressions or comparing models, not for quoting precise rates.
- The fact-check is a strong filter, not a guarantee. Rule checks catch new numbers and tool names, not subtler inflation such as "built" becoming "led".
- Web lookups and alert-email parsing are heuristic. A job only on LinkedIn cannot be applied to automatically, and its closing cannot be detected.
- Indeed jobs cannot be dated, because their IDs do not increase over time.
- Adding a Comeet company as a board needs an API token found by hand. Companies Scout finds through its Comeet search don't need one.
- The Anthropic SDK's structured-output helper does not enforce string enums or numeric ranges, so the scorer enforces them in its own post-processing.
- The Submitter does not solve CAPTCHAs, create accounts or sign in; Workday, iCIMS, Taleo and SuccessFactors applications are handed to the user, as are applications on LinkedIn, Indeed and Israeli job boards.
- The built-in `npm run schedule` command uses launchd and works only on macOS.
