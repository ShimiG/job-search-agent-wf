# Job Agents

A job search pipeline built from four AI agents that share one SQLite database, with a local web page
that coordinates each run.

- **Scout** collects postings from company job boards and from LinkedIn and Indeed alert emails, drops
  the ones that don't fit your rules, merges duplicates, and asks Claude to score the rest against your CV.
- **Tailor** writes a CV and cover letter for each job you pick, then fact-checks every reworded claim
  against your own CV.
- **Submitter** fills in and submits the application forms: with you clicking Submit, or on its own
  within limits you set.
- **Archiver** reads your email every hour and files each reply (rejection, assessment, interview,
  offer) under its application, with a running report. A local model reads your mail, so it never
  leaves your Mac.
- **The review page** (`npm run review`) is where you follow a run: matches appear as they're scored,
  you pick jobs, read and approve the tailored applications, and watch them being sent.

```
job boards ─┐                                       review page
alert email ┴─► Scout ─► shortlist ─► you pick ─► Tailor ─► you approve* ─► Submitter ─► sent
               filter, dedupe, score,              draft, fact-check,        fill, submit,
               look up full postings               render PDFs               security codes
                                                   * optional: see "Review before sending"
```

LangGraph is optional: the same agents run as LangGraph graphs when its server is up, so every run is
visible in LangGraph Studio.

## Quick start

Requires Node.js 22+, Google Chrome (for PDFs and filling forms), and an
[Anthropic API key](https://platform.claude.com).

1. **Install and create your config files.**
   ```bash
   npm ci
   npm run scout -- init        # creates config/, data/ and .env from examples/
   ```
2. **Add your API key** to `.env` (`ANTHROPIC_API_KEY=...`).
3. **Open the review page and upload your CV.**
   ```bash
   npm run review               # opens http://127.0.0.1:4100
   ```
   Under **Settings → Your CV**, upload a PDF or Word file. Check the preview (anything not word for word
   from your file is flagged) and click **Save as my CV**. The starter CV is blank, so **Run Scout**
   stays greyed out until you've saved one (scheduled runs skip too: scoring needs your CV).
4. **Say what you're looking for** in `config/preferences.json`: target roles, title keywords,
   locations, seniority, languages.
5. **Add job sources.** Company job boards (see [Job boards](#job-boards)):
   ```bash
   npm run scout -- add-source https://job-boards.greenhouse.io/somecompany
   ```
   and, optionally, alert emails from LinkedIn, Indeed, Drushim, AllJobs, JobMaster, ZipRecruiter and
   Greenhouse boards (see [Alert emails](#linkedin-indeed-and-israeli-job-board-alert-emails)).
6. **Try a free run first.** On the review page, or with
   `npm run scout -- run --no-score`, which fetches and filters without calling Claude. Check what
   gets through, adjust your preferences, then click **Run Scout** for a scored run.
7. **Pick, approve, send.** Tick jobs on the **Shortlist** and click **Send to Tailor**. Read each
   application in **Ready to send** (CV and cover letter PDFs) and click **Approve and send**.
8. **Schedule it** (macOS) so Scout runs before you start your day:
   ```bash
   npm run schedule -- on 08:00 --days sun,tue,thu
   ```

### A typical week

Scout runs on schedule, and when jobs reach your shortlist it opens the review page. You tick the ones
you want and send them to the Tailor. A minute or two later they're in **Ready to send**; you read
them, approve, and the Submitter sends them (in **Auto** mode without a window, in **Assist** mode
with a browser where you click Submit). Applications you send yourself on LinkedIn or elsewhere are
picked up from their confirmation emails, so Scout never shows you those jobs again.

## Configuration

`init` copies these from `examples/`. All are git-ignored: they hold personal data.

| File | What's in it |
|---|---|
| `data/master-cv.json` | Your CV as structured data, blank until you upload one via **Your CV** on the review page. Every highlight has an `id`: the Tailor cites these to prove each claim in a tailored CV comes from you. |
| `config/preferences.json` | Target roles, title keywords, seniority, locations (`allowOnsite`, remote rules), languages, score cutoffs, web lookups. |
| `config/sources.json` | Job boards, and inbox reading (`emailAlerts`): alert emails, application confirmations and replies. |
| `config/tailor.json` | Your email and phone for the CV header, languages, length limits, the CV's sections and their order (`cv.sections`), cover-letter style. |
| `config/submit.json` | Submitter settings and your answer bank for screening questions. |
| `.env` | API key and optional settings below. |

| `.env` setting | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Required for scoring, tailoring, lookups and CV upload. |
| `SCOUT_ADVISOR_MODEL` | A stronger model the Claude scorer consults on borderline postings (provisional score 50–80, or 40–90 in a batch run, or an unclear requirement), at most once per job. Default `claude-opus-5-5`; `off` turns it off. Not used with a local model. |
| `SCOUT_MODEL`, `TAILOR_MODEL`, `ENRICH_MODEL` | Models for scoring, tailoring/form answers, and web lookups. `claude-haiku-5-5` is much cheaper for scoring; `ollama:gemma3:12b` scores for free on your Mac (see [Local models](#local-models-ollama)). |
| `ARCHIVER_MODEL` | The local model that reads your email for the Archiver. Default `ollama:gemma3:12b`. |
| `OLLAMA_URL` | Where Ollama listens. Default `http://127.0.0.1:11434`. |
| `IMAP_HOST`, `IMAP_PORT`, `IMAP_USER`, `IMAP_PASSWORD` | The inbox Scout reads: alert emails, application confirmations, security codes. |
| `REVIEW_REMOTE=true` | Lets your phone open the review page (see [On your phone](#on-your-phone)). |
| `REVIEW_AUTO_OPEN=false` | Stops Scout from opening the review page when it finishes. |
| `REVIEW_PORT`, `LANGGRAPH_URL` | Defaults 4100 and `http://127.0.0.1:2024`. |
| `LOG_LEVEL` | `debug`, `info` (default), `warn` or `error`: how much the agents print. |
| `LOG_TO_FILE=false`, `LOG_KEEP_DAYS` | Turns off the log files in `data/logs/`, or keeps them longer than 30 days (see [Logs](#logs)). |
| `AXIOM_TOKEN`, `AXIOM_DATASET` | Also send log lines to Axiom, to search them online (see [Logs in Axiom](#logs-in-axiom)). Off when either is empty. |
| `AXIOM_URL`, `AXIOM_LEVEL`, `AXIOM_APP`, `AXIOM_SKIP_AGENTS` | Axiom edge deployment (default US East), lowest level sent (default `info`), the `app` field (default `job-agents`), and agents kept off Axiom (default `archiver`). |

### Projects in your CV

The Tailor shows at most `cv.maxProjects` projects (2 by default) and picks the ones that fit each job,
so your CV should list all of them, each with several highlights to choose from. To add or update them
without uploading the whole CV again:

```bash
npm run scout -- cv-projects my-projects.json
```

The file is `{ "projects": [ { "id", "name", "stack": [], "highlights": [ { "id", "text" } ] } ] }`. A
project with the same ID or the same name replaces the old entry, the rest are added, and projects the
file doesn't list stay (`--replace-all` removes them). Highlight IDs must be unique across the CV. The
old CV is kept next to it as a backup.

### Links in your CV

Your portfolio, website, LinkedIn and GitHub addresses live in the CV's `links`. Each is printed in the
header of every tailored CV, and the Submitter types it into the matching form field: `linkedin` and
`github` into theirs, `website` or `portfolio` into any field that asks for a portfolio, website,
personal site or blog. To set one without uploading the CV again:

```bash
npm run scout -- cv-link portfolio https://you.example.com/
npm run scout -- cv-link                       # list them
npm run scout -- cv-link portfolio --remove
```

The address has to be written in full, starting with `https://`. A `profile.linkedin`, `profile.github`
or `profile.website` set in `config/submit.json` is what forms get instead, and `website` comes before
`portfolio`; the command says so when one of those is in the way. The old CV is kept as a backup.

### Checking your CV

The Tailor only rewords what your CV says and never adds a figure, so a weak highlight stays weak in
every CV it writes. `cv-check` reads `data/master-cv.json` by the same writing rules the Tailor's
bullets are held to and lists what to fix at the source:

```bash
npm run scout -- cv-check
```

- **Wording:** highlights that open with "Responsible for", "Worked on" or a noun instead of an active
  past-tense verb, use I/we/my/our, spell a number out ("three services"), lean on words that praise
  the work without describing it ("successfully", "cutting-edge"), or run past 300 characters (usually
  two things the Tailor could choose between).
- **Skills:** a grade you gave yourself ("Python (Advanced)", "90%"), tools every office uses (Jira,
  Slack, Microsoft Office), repeats, and skills that no highlight, project stack or certificate shows.
- **No number:** highlights with no figure in them, listed separately. Add one only if you have a real
  one; the check never suggests a number.
- A summary over about four lines, more than 30 skills, and roles with fewer than 2 highlights.

It only reports; nothing is rewritten. The wording rules are for English; a Hebrew or Russian CV is
checked for length, skills and numbers. The same check is on the review page under
**Settings → Your CV**.

## Where jobs come from

### Job boards

Scout reads the public job-board APIs of the systems companies host their careers pages on. Open a
company's careers page, click into any job, copy the URL, then:

```bash
npm run scout -- add-source https://job-boards.greenhouse.io/somecompany
npm run scout -- add-source https://jobs.lever.co/somecompany
npm run scout -- add-source https://jobs.ashbyhq.com/somecompany
npm run scout -- add-source https://apply.workable.com/somecompany --company "Some Company"
npm run scout -- add-source https://www.comeet.com/jobs/somecompany/AB.C12 --token <token>
npm run scout -- add-source https://somecompany.wd5.myworkdayjobs.com/en-US/SomeCareers
npm run scout -- add-source https://careers.smartrecruiters.com/SomeCompany
npm run scout -- sources     # what's configured and whether each board worked last time
```

**Comeet** (common in Israeli tech) needs an API token as well as the company ID: view the careers
page source and search for `token`. A board that returns 404 almost always has the wrong token;
`sources` shows it as FAILING. To pause a board, set `"enabled": false` in `config/sources.json`.

You don't need this for every company: see the next section.

Board jobs have full descriptions, and a job that disappears from its board is closed automatically.

**Workday and SmartRecruiters** (many large employers) list jobs without descriptions, so each posting
costs one more request, and big employers list thousands. Each board reads at most `maxJobs` postings
per run (200 by default). For a big one, add `search` terms in `config/sources.json`, which use the
site's own search box:

```json
{ "ats": "workday", "host": "nvidia.wd5.myworkdayjobs.com", "tenant": "nvidia", "site": "NVIDIAExternalCareerSite",
  "company": "NVIDIA", "search": ["automation", "solutions engineer"], "maxJobs": 200, "enabled": true }
```

A run that hits the cap doesn't close the jobs it didn't reach. Workday needs an account per company to
apply, so the Submitter hands Workday jobs to you; SmartRecruiters forms are filled like any other.

### Companies hiring through Comeet

Scout also finds companies on Comeet by itself. About once a day Claude (Haiku 5.5, or `ENRICH_MODEL`)
runs up to 5 web searches for your `targetRoles` and the first of your `locations.allow`: Comeet's own
careers pages, and public pages where employees shared a Comeet link. The links are taken from the search
results and from the pages they lead to, never from what Claude writes. Any link to a company is enough,
even to a job that has closed: its public Comeet page lists everything it has open, so no API token is
needed. Companies found are remembered and read on every run at no cost, and their jobs go through the
same filters and scoring as any other. A closed job leaves your shortlist when it leaves the page.

A search costs about 5 cents. Settings are in `config/sources.json` (these are the defaults):

```json
"comeetSearch": { "enabled": true, "roles": [], "everyHours": 20, "maxCompanies": 100 }
```

`roles` replaces `targetRoles` as what to search for. LinkedIn and Facebook pages are never opened, because
their terms forbid automated access, so links shared only there aren't found: paste those with **Add a job**.

**Referral links.** A Comeet link an employee shared carries a code (`coref=1.10…`) that records them as
the person who referred you. Scout always saves the plain link. When it has seen a referral link for a job,
the card on the review page says **Referral link available**, and nothing uses it until you tick it, for
that job only. With it on, the Submitter applies through that link and answers "How did you hear about us?"
with the referral link instead of your usual answer; questions about who referred you are left to you. A
referral link you paste yourself is treated the same way.

### Public remote-job boards

Two boards publish their listings through a free, documented API for others to reuse, with jobs from
many employers, all remote:

```bash
npm run scout -- add-source https://remotive.com
npm run scout -- add-source https://jobicy.com
```

| Board | What Scout reads | The board's conditions, which Scout keeps to |
|---|---|---|
| [Remotive](https://github.com/remotive-com/remote-jobs-api) | Every active job, in one request (listings are 24 hours behind the site) | Link back to the Remotive page and name Remotive as the source; at most 4 fetches a day |
| [Jobicy](https://github.com/Jobicy/remote-jobs-api) | The last 7 days, page by page | Keep Jobicy as the source and its own job link; no new pass more often than once an hour |

Every job keeps the board's link and shows the board as its source. A run that comes too soon after the
last fetch (6 hours for Remotive, 1 for Jobicy) skips the board and says so. A remote job's location is
where the candidate may live ("Worldwide", "Europe", "USA Only"): `locations.remoteExclude` in
`config/preferences.json` drops the ones that rule you out. To narrow what is read, edit the entry in
`config/sources.json`: Remotive takes one `category` and one `search`; Jobicy takes `geo` regions, one
`industry`, one `tag` and a `maxJobs` cap. Neither board has an application form: the Submitter hands
these to you, with **Find the company's application page**.

### LinkedIn, Indeed and Israeli job board alert emails

LinkedIn and Indeed forbid automated access, but they email you alerts, and Scout reads those:

1. Create job alerts on the sites. Have them sent to a Gmail address you also apply with (that inbox
   also receives application confirmations and security codes, which Scout uses too).
2. Turn on 2-Step Verification in that Google account and create an **app password**.
3. Set `IMAP_USER` and `IMAP_PASSWORD` in `.env`, and `"emailAlerts": { "enabled": true }` in
   `config/sources.json`.

Seven are built in: LinkedIn (saved-search alerts and "X is hiring" emails), Indeed, Drushim, AllJobs
(its Hebrew "סוכן חכם" alerts), JobMaster, ZipRecruiter, and job alerts from companies' Greenhouse boards.
Hebrew cards are read too: buttons such as "שליחת קו״ח", job-type lines such as "משרה מלאה" and labelled
fields such as "חברה:" / "מיקום:" are recognised. Add others under `emailAlerts.feeds` (capture group 1
of `linkPattern` must be the job ID). When a board's links don't show the job's own address
(ZipRecruiter's are click-tracking links), use `"urlTemplate": "{link}"` to keep the link as it is:

```json
{ "name": "examplejobs", "from": "example-jobs.com", "linkPattern": "example-jobs\\.com/job/(\\d+)", "urlTemplate": "https://example-jobs.com/job/{id}" }
```

`from` is matched by Gmail's search, which matches whole parts of an address: use `linkedin.com`,
not `noreply@linkedin.com`.

Alert emails only say the title, company and location, so these jobs are **partial**:

- They're scored conservatively and have their own cutoff, `scoring.partialThreshold`.
- **Web lookup:** for partial jobs that make your shortlist, Claude (Haiku 5.5 by default, `ENRICH_MODEL`
  to change it) searches the web for the same job on the company's own careers page or ATS. The pages it
  finds are opened in headless Chrome on your computer, so script-built pages like Comeet and Ashby
  read properly; a site copying the posting is followed to the company's page when it links to it.
  Claude then copies the full posting off the page, and it's accepted only if the text is on that page.
  The job is scored again against the full-posting cutoff, and the company's application page becomes
  where the Submitter applies. LinkedIn, Indeed, Glassdoor and ZipRecruiter are never searched or
  opened. About 1–3 cents per lookup; `enrich.maxPerRun` caps them per run.
- **Old jobs:** alert emails carry no posting date, so a LinkedIn job's age is estimated from its job ID
  (they're handed out in order). Jobs clearly past twice `maxAgeDays` are dropped before scoring.
- **Closed jobs:** a looked-up posting that says it's closed, or a company page that disappears, takes
  the job off your shortlist. LinkedIn alert jobs are checked too: each run re-opens the job's public
  LinkedIn page (the one anyone sees without signing in; one plain request, no search, no sign-in) for
  jobs from your shortlist up to ones stuck in Sending, at most 40 a run, and a page showing "No longer
  accepting applications" closes the job wherever it is. A page LinkedIn won't show (a sign-in wall, a
  rate limit) changes nothing. `"checkClosed": false` under `emailAlerts` turns this off.

### Applications you send yourself

Scout reads application confirmation emails (LinkedIn's "your application was sent to…", Indeed's
"Indeed Application:", and the usual "Thank you for applying" emails from company sites and ATSs) and
marks those jobs as applied. They count towards the Submitter's per-company limit. Turn it off with
`"trackApplications": false` in `config/sources.json`.

**Applied or dismissed, never shown again.** Every Scout run checks everything you've applied to (from
those emails, from the Submitter, or **I applied myself**) and everything you've dismissed, before
filtering or scoring anything, and removes every other listing of the same job: a re-post, the same job
on another board, or the same job in another alert feed (LinkedIn vs. Drushim vs. AllJobs), including any
already on your shortlist. Picking, dismissing or marking a job applied clears its other listings right
away. It's the same job when it has the same job page address (tracking parameters ignored) or the same
company and title (same level: "Senior" and "Junior" don't match). Two listings from one board in
different cities count as separate openings. Jobs the Tailor or Submitter are already working on are
protected the same way, so nothing is applied to twice. Removed listings are kept as duplicates of the
job they repeat, with the reason, and cost nothing to score. The run summary shows how many were
skipped. Picking a dismissed job again (`npm run scout -- pick <id>`) brings it back.

The Archiver covers the rest: any reply it reads about an application nothing has recorded (a
confirmation worded some other way, a rejection, an assessment, an interview, an offer) records that
application from the email, so applications you sent yourself count in the stats like the ones sent
here. See [Archiver](#archiver).

### Which applications get callbacks, and what it costs

The Archiver's replies also show which sources and scores pay off. The **Stats** tab (and
`npm run scout -- results`) breaks your applications down by where Scout found the job (LinkedIn alerts,
Drushim, a company's board…) and by the score it gave it, with a callback rate for each. A callback is
an assessment, an interview or an offer, and one followed by a rejection still counts. Applications from
the last 14 days show as waiting and are left out of the rate. Use it to tune your score cutoff and drop
sources that never answer.

**What it costs.** Every Claude call is recorded with its token counts and priced at list rates for the
model that ran it: scoring (the advisor's part at the advisor's rate), web lookups, tailoring,
fact-checking, form answers, pasted links and CV uploads. A local model's calls (the Archiver reading
replies, local scoring) are recorded with their tokens and time and cost nothing, so they never appear
in spending. Each call also carries how long it took, and one that failed is recorded with its reason.
Each run's summary ends with its cost; the Stats tab and `npm run scout -- results`
show the last 30 days by purpose, the total, and the all-in cost per application sent and per callback
(scoring jobs you skipped is part of what an application costs). Cards in Ready to send show what that
job has cost so far. Figures are estimates from token counts; your Anthropic console has the exact
bill. Prices live in `src/llm/cost.ts`: a model that isn't listed there is priced as Sonnet 5.5.

### The numbers, for a write-up

```bash
npm run scout -- case-study            # prints it; saved as data/case-study.md and .json
npm run scout -- case-study --out ~/Desktop/numbers.md
```

One document with everything counted from your database:

- **Funnel:** found, passed the rules, scored, shortlisted, picked, tailored, approved, sent, each with
  its share of the stage before; per source; and why jobs were filtered out.
- **Scoring against your own decisions:** the median score of jobs you picked and of jobs you dismissed,
  the chance a pick outscored a dismissal (AUC: 50% is a coin flip), the same among shortlisted jobs
  only (the stricter number: dismissing a job shown as a poor fit mostly repeats the score), what each
  cutoff from 45 to 75 would have kept, how many picks came from below the cutoff, how often the advisor
  was consulted. No model is asked: your picks are the answer key.
- **Tailoring:** bullets written, kept in your exact words, reworded; rewordings taken back by the rule
  checks and by the fact-check; letters rewritten; claims left for you; keyword coverage; page fit; PDF
  text; wording.
- **Sending and replies:** attempts by mode and by application system, why an attempt ended without
  sending, who answered each form field,
  replies by kind, days to a first answer and to a rejection, callbacks by source, score and method.
- **Cost:** by purpose, model and week; what prompt caching and batch scoring saved; the cost of a
  scored job, a tailored CV, a filled form, an application and a callback; what the local model handled.
- **Reliability:** failed calls to Claude and to the local model, why they failed, median and
  95th-percentile call times, runs that didn't finish.
- **Evals:** the latest result of each suite you ran (below).

It names no company, job or person: a company's own application site is "Other sites", and filter
reasons are grouped. Every rate comes with the counts behind it, and one from fewer than 20 cases is
marked with an asterisk. Read it before you publish all the same: it is your data. Costs, call times
and failures are only known from when they started being recorded.

### Evals

The numbers above are yours and nobody can rerun them. Evals are the other kind: fixed, fictional
cases in [`evals/`](evals/README.md), run through the same code the agents use.

```bash
npm run eval -- scoring                 # good fits shortlisted? keyword traps and dealbreakers rejected? planted instructions ignored?
npm run eval -- scoring --no-advisor    # the same without the advisor model, to see what it adds
npm run eval -- factcheck               # plain and subtle inventions in a reworded CV caught? honest ones left alone?
npm run eval -- factcheck --rules-only  # the rule checks alone: no model, no cost
npm run eval -- replies                 # the Archiver's local model sorting 38 emails
npm run eval -- all
npm run eval -- compare                 # each suite's latest run per model, side by side
npm run eval -- decisions [--no-advisor]  # your own picks and dismissals, re-scored (your data, not a fixed set)
```

`decisions` is the one to use when choosing a model or deciding whether the advisor is worth its cost:
the fixed cases have clear answers that every model gets right, while your own shortlist is where
scores are close. See [`evals/README.md`](evals/README.md).

`scoring` and `factcheck` call Claude (a few cents; the result says how much) and `replies` needs
Ollama. `--model` tests a different model, which makes these the way to compare Haiku with Sonnet, or
a local model with Claude, before switching. Results are saved under `data/evals/` and appear in the
case study, with a side-by-side table once a suite has been run with two models. Each suite has plain
cases and harder ones (keyword traps, disguised fits and single dealbreakers for scoring; inventions
with no number or name to catch for the fact-check; requests hidden inside receipts for replies),
reported on separate lines. The rule checks alone, which need no model, catch 5 of the 12 plain
inventions (the ones that add a number or a name), none of the 12 subtle ones, and take back none of
the 24 honest rewordings; what the fact-checker adds on top is what `npm run eval -- factcheck`
measures. The samples are small: read
[`evals/README.md`](evals/README.md) before quoting a rate.

### Logs

Every agent also writes its log lines, debug ones included, to `data/logs/<date>.jsonl`, one JSON
object per line: `{"t", "level", "agent", "msg", "meta"}`. To see what went wrong in a run:

```bash
grep '"level":"error"\|"level":"warn"' data/logs/$(date -u +%F).jsonl
```

Files older than 30 days are deleted when an agent starts (`LOG_KEEP_DAYS` changes that);
`LOG_TO_FILE=false` turns the file off. The logs name jobs and companies and stay in `data/`, which is
git-ignored.

#### Logs in Axiom

The same lines can also go to [Axiom](https://axiom.co), whose free plan is plenty for this, so you can
search them online and keep them after the local files are pruned. It's off until you set it up:

1. Sign up at [app.axiom.co](https://app.axiom.co). When you create the organization, pick the region
   (US East or EU Central): it can't be changed later.
2. **Datasets → New dataset**, and name it, e.g. `job-agents`.
3. **Settings → API tokens → New API token**. Under Permissions pick **Basic**, and under Dataset access
   allow ingest into that dataset only. Copy the token (it's shown once).
4. In `.env`:
   ```bash
   AXIOM_TOKEN=xaat-...
   AXIOM_DATASET=job-agents
   # only for an EU organization:
   AXIOM_URL=https://eu-central-1.aws.edge.axiom.co
   ```

Each event is `{"_time", "level", "app", "agent", "msg", "meta"}`, at `info` and above
(`AXIOM_LEVEL=debug` sends everything). In Axiom, open the dataset and query, for example
`['job-agents'] | where level == "error"`. Lines are sent in batches every second and when an agent
finishes; if Axiom can't be reached, an agent prints one warning and carries on.

The lines name jobs and companies, and they leave your Mac. The Archiver's lines quote your email
subjects, so they're kept off Axiom unless you clear `AXIOM_SKIP_AGENTS`.

`src/util/axiom.ts` has no dependencies and no imports from this project: to send another Node
project's logs to Axiom, copy it over and call `axiomFromEnv()?.send({ level, msg })`. Set `AXIOM_APP`
in each project to tell them apart in one dataset.

## The review page

```bash
npm run review               # http://127.0.0.1:4100
npm run review -- restart    # stop everything of this app that's running, start a fresh page
```

Scout starts the page in the background when it has jobs for you, and that copy keeps running. After
updating the app or editing `.env`, run `npm run review -- restart`: it stops every process of this
app (background review pages, a Scout or Archiver run in progress, a page open in another terminal),
starts a new page in the background (output in `data/logs/review.log`) and gives the terminal back.

| Tab | What you do there |
|---|---|
| **Shortlist** | Matches appear as they're scored, newest day first and best score first within a day, with why each fits and its gaps. Tick jobs, then **Send to Tailor** or **Dismiss**. Filter to full postings or partial ones, and sort by **Newest** (the default), **Score** or **Name** (job title, A to Z); the browser remembers your choice. A line above the jobs says when Scout last finished a run. **I applied myself** on a card records a job you applied to on your own: it moves to Applied, and other listings of the same job are removed. |
| **Tailoring** | Each picked job while its CV and cover letter are written and fact-checked. |
| **Ready to send** | The CV and cover letter (PDF links), anything the fact-check couldn't verify, ATS keyword coverage, and the tailoring report. **Approve and send**, **Edit** (tell Claude what to change in the CV, the cover letter or both; it edits the current version under the same rules and fact-check as tailoring), **Redo with a note**, or **Reject**. |
| **Sending** | The Submitter at work, and jobs you apply to yourself because they are on a site it doesn't apply on. Anything that needs you shows the reason and a screenshot, with **Open it in the browser to finish**, **Find the company's application page** (alert jobs) or **I applied myself**. |
| **Applied** | Every application in play, sent by the Submitter or by you: its stage (read from your email by the Archiver, or set by you), replies, things you're asked to do, its CV and cover letter, and every answer Claude wrote on the form. **Check email now** runs the Archiver. An application moves to **Settings → Archive** 30 days after you applied (whatever its stage), when you set its stage to Rejected yourself, or with **Send to archive**. A rejection read from email alone doesn't move it. |
| **Below cutoff** | Jobs that scored under your cutoff, in case one deserves a look. Cards have the same **I applied myself**. |
| **Stats** | How your applications are doing: replies, interviews, applications per week, how many were sent with this tool and how many by you, callback rates by source and by score, why you rejected applications before sending them, and what Claude has cost. |
| **Settings** | The shortlist's minimum score, **Review before sending**, your CV and certificates, and the **Archive**: applications moved out of Applied (**Back to Applied** returns one, even one older than 30 days), and picked jobs never sent. |

**Remove** on any card (Shortlist, Below cutoff, Tailoring, Sending; it's **Reject** in Ready to send)
takes the job off every list, whatever stage it's at, and nothing applies to it. If the Tailor or
Submitter was working on it, it stays removed. A sent application is your record: archive it instead.
For an application you had picked (Tailoring, Ready to send, Sending), it asks for a reason first:
**Already applied**, **No longer available** or **Changed my mind**. **Stats** counts them under
"Applications you rejected".
From the terminal: `npm run scout -- remove <id...>`.

**Paste a link** to the company's own page for a job (from LinkedIn's Apply button, a careers site…).
What it does depends on where the job is:

| Where | What happens | Cost |
|---|---|---|
| Shortlist | The full posting is read from the page (in a hidden Chrome, so script-built pages work too) and scored, then the application is tailored from it. | about 2–3¢ + tailoring |
| Ready to send | The page becomes where to apply: the application is approved and the Submitter applies there. | free |
| Sending (stuck) | The Submitter applies there with the application you already have. | free |

The page must be open and about the same job, or it's refused; a closed one removes the job. LinkedIn,
Indeed, Glassdoor and ZipRecruiter links are refused: open the job there and paste the company page you land on.

**Add a job** (top of the page) adds one Scout didn't find. The link is required; the description is
optional:

| You paste | What happens | Cost |
|---|---|---|
| The link only | The posting is read from the page (same rules as pasting a link above). **Add and score** puts it on your shortlist with a score; **Send straight to Tailor** skips scoring and tailors from the posting. | about 2–3¢ + scoring or tailoring |
| The link and the description | **Score it** puts it on your shortlist with a score; **Send straight to Tailor** skips scoring. The link isn't opened: it's only where the Submitter applies. | about 1¢ + scoring or tailoring |

A job you add skips the hard filters and stays on your shortlist whatever it scores. One already on
your shortlist or further along (same link, or same company and title) is refused, so nothing is
applied to twice.

**Run Scout** starts a run from the page. With the LangGraph server up, every step runs there (a
pipeline run waiting at its pick or approval step is continued from the page); without it, the page
runs the agents itself. Leave the page running until the **Sending** tab is done.

### Submitter modes

Chosen at the top of the page; the mode set when you approve is the one used.

| Mode | Browser | Submits? |
|---|---|---|
| **Assist** | visible | You click Submit. Missing answers are outlined in red. |
| **Prepare** | hidden | Never. Fills the form and saves a screenshot, to check what it would send. |
| **Auto** | hidden | Yes, within the limits in [Auto mode](#auto-mode). Needs `"autoSubmit": true`. |

### Shortlist minimum score

**Settings → Shortlist** sets the score a job needs to reach your shortlist (0–100, default 65), and a
separate minimum for job alerts known only by their title (empty: the same). They're saved to
`scoring.threshold` and `scoring.partialThreshold` in `config/preferences.json`, and jobs already scored
move onto or off your shortlist right away, without scoring anything again. Jobs you add yourself stay
on it whatever they score.

### Keeping the shortlist fresh

Every second Scout run clears the shortlist and rebuilds it from what your sources list at that moment,
so deleted postings and old alerts don't pile up. `shortlist.refreshEveryRuns` in
`config/preferences.json` changes how often (default 2; 1 is every run, 0 never).

- **Stays:** a job a source returned on that run. For alert jobs, that means an alert from the last
  `emailAlerts.sinceDays` days (default 3) mentions it. It keeps its score, so nothing is scored twice.
- **Goes:** a job no source returned, and one now older than `maxAgeDays`. If a later run finds a cleared
  job listed again, it comes back with its score.
- **Never cleared:** jobs you added yourself, jobs from a source that failed or was skipped on that run
  (nothing says they're gone), and anything you picked, applied to or dismissed.

By default the list is sorted by date, newest day first (for an alert job, the day its alert arrived), then by
score. Web lookups go to the newest jobs first too. `npm run scout -- list --status filtered_out` shows
cleared jobs with the reason.

### Review before sending

The switch under **Settings → Sending** (`requireApproval` in `config/submit.json`). **On** (default): each tailored
application waits in **Ready to send** for you. **Off**: applications go to the Submitter as soon as
they're tailored, in the current mode. Ones with claims the fact-check couldn't verify still wait for you.

### Your CV

Upload a PDF or Word (.docx) CV and Claude converts it into `data/master-cv.json`, keeping your wording
(about 5 cents). You see the result before saving: any line not word for word in your file is flagged,
and you can add LinkedIn, GitHub and website links that a PDF only shows as clickable words. Saving keeps
the previous CV as a backup and puts your email and phone in `config/tailor.json`.

Below the upload, **CV check** shows how the CV itself reads: how many highlights state a number, which
ones break a writing rule, and which skills nothing backs up (see
[Checking your CV](#checking-your-cv)).

### Certificates

**Settings → Certificates** keeps certificates you hold: PDF, PNG or JPG, up to 5 MB each, at most 20.
The file type is checked from its content, not its name. Give each a title as it should read on your
CV, and optionally who issued it and the year. Files and their details are stored in
`data/certificates/`, and you can view or remove each one there.

- **Scout:** scoring sees them as part of your CV, so a certification a posting asks for counts as met.
  Jobs already scored keep their score; `npm run scout -- reevaluate` scores them again.
- **Tailor:** your certificates are part of the CV it writes from. It lists the ones relevant to the
  job under **Certifications** (up to `cv.maxCertifications`, default 4), in your wording, and may cite
  one in the cover letter. The fact-check treats them like the rest of your CV, so a certificate you
  didn't upload is removed.
- **Submitter:** attaches them only to an upload field that asks for certificates or certifications
  (also תעודות/הסמכות). A field that takes several files gets all of them, a single upload gets the
  first you added, and only types the field accepts are sent. A form without such a field never gets
  them.

### On your phone

Off by default: the page answers only the computer it runs on. To use it from your phone:

1. Add `REVIEW_REMOTE=true` to `.env` and restart the page. Allow `node` to accept incoming connections
   if macOS asks.
2. Click **On your phone** on the computer's page and scan the QR code once. The link carries a secret
   key (kept in `data/review-key`); the phone remembers it, and other devices get nothing.

That works on the same Wi-Fi. To use it anywhere, install [Tailscale](https://tailscale.com) on the
computer and the phone: the panel then also shows a Tailscale address, private to your devices. The
computer must be awake with the page running; use Auto mode from the phone (Assist opens forms on the
computer). To lock out every device that has the link, delete `data/review-key` and restart the page.

## Running on a schedule

On macOS, `npm run schedule` installs a launchd job, so nothing needs to be running: not VS Code, not a
terminal, not a server.

```bash
npm run schedule -- on 08:00 --days sun,tue,thu   # or --days sun-thu; every day if left out
npm run schedule -- on 08:00 --batch               # score at half price (see Batch scoring below)
npm run schedule -- status                         # when it runs, and the end of its log
npm run schedule -- off
```

Each run is a full Scout run; when jobs reach your shortlist it starts the review page and opens it. If
the Mac is asleep at that time, the run happens when it wakes; if it's off, that run is skipped. A run is
skipped if Scout is already running. The log is `data/logs/scout-schedule.log`. If you switch Node
versions, run `on` again: the job points at the current Node.

The Archiver has its own hourly job (log: `data/logs/archiver-schedule.log`):

```bash
npm run schedule -- archiver on | status | off
```

Elsewhere, keep `npm run scout -- watch --cron "0 8 * * 0,2,4"` running, or have cron or Task Scheduler
run `npm run scout -- run --open-review` in the project folder.

## Local models (Ollama)

The Archiver, and optionally scoring, run on a model on your own Mac through
[Ollama](https://ollama.com): free, and nothing is sent anywhere. `gemma3:12b` needs about 8 GB of disk
and runs well on an Apple Silicon Mac with 16 GB of memory or more.

```bash
brew install ollama
brew services start ollama      # runs in the background, also after a restart
ollama pull gemma3:12b
```

To score with it, set `SCOUT_MODEL=ollama:gemma3:12b` in `.env`. It's slower than Claude (about
20–30 seconds a job) and less sharp, so it learns from Claude: the prompt includes eight jobs Claude
already scored, spread from poor to strong fits, to copy Claude's strictness. Before switching, see how
close it gets on your own jobs:

```bash
npm run scout -- compare-scorers --limit 40
```

It re-scores jobs Claude scored (not the examples), and writes `data/scorer-comparison.md`: the average
difference, how often both make the same shortlist decision, the score shift that lines them up best,
and the jobs they disagree on. Nothing is saved to the jobs. Web lookups for alert jobs still use
Claude.

## LangGraph (optional)

The agents are also LangGraph graphs (`src/graph/graphs.ts`):

| Graph | What it does |
|---|---|
| `pipeline` | Scout → pause for your picks → Tailor → pause for your approval → Submitter |
| `scout`, `tailor`, `submitter`, `archiver` | One agent each |

```bash
npm run graph          # LangGraph dev server on http://127.0.0.1:2024
```

Open `https://smith.langchain.com/studio?baseUrl=http://127.0.0.1:2024` in Chrome (Safari blocks it;
use `npm run graph:tunnel` there). Starting the `pipeline` graph opens the review page, which answers
its pauses for you. You can also answer them in Studio with `{"pick": [ids]}` and
`{"approve": [ids], "force": false}`.

LangGraph adds a record of every run in Studio, and runs that carry on if the review page closes. It's
also the place to grow the design: splitting an agent into a coordinator and specialists, parallel
steps, retries. Use the npm-installed CLI (`langgraphjs`); the Python `langgraph` CLI can't run these
TypeScript graphs without Docker.

## How each agent works

### Scout

Filters run before any model call, so tuning them is free:

```bash
npm run scout -- run --no-score
npm run scout -- list --status filtered_out    # every dropped job shows its reason
npm run scout -- list --status queued          # what would be scored
```

- Keyword lists are whole-word, case-insensitive and work in Hebrew: `"ai"` matches "AI Engineer" but
  not "Maintenance".
- `locations.allow` includes `"israel"`, so any Israeli location passes; `allowOnsite: false` keeps only
  hybrid and remote jobs there. Remote jobs restricted to excluded regions are dropped.
- If good jobs show up as `title_include` in `filtered_out`, add words rather than removing the filter.
- `languages.blockRequired` drops "Fluent German required" but keeps "German is a plus".

Each remaining posting goes to Claude with your CV and preferences and gets a 0–100 score, match
reasons, gaps and dealbreakers (a dealbreaker caps the score at 40). Jobs at or above
`scoring.threshold` (default 65) are shortlisted; partial ones need `scoring.partialThreshold`. Editing
either cutoff re-sorts scored jobs on the next run without scoring them again. `scoring.maxJobsPerRun`
caps scoring per run; the rest wait for the next run. Postings are untrusted input: the prompt tells the
model to ignore instructions inside them. After changing preferences or your CV,
`npm run scout -- reevaluate` sends Scout's jobs back through filters and scoring.

**Batch scoring** (`npm run scout -- run --batch`, or `--batch` on the schedule) sends the run's
postings to Claude as one batch: every token costs half as much, and the scores come back later,
usually within the hour and 24 hours at most. It suits runs nobody is waiting on.

- The run waits for the scores for `scoring.batchWaitMinutes` (60 by default; 0 doesn't wait), then
  carries on as usual: shortlist, web lookups, the review page.
- If they haven't arrived by then, the run ends and the next Scout run of any kind collects them first.
  The review page says how many postings are out being scored.
- A posting in a batch is never scored a second time, and a score that arrives for a job you've since
  applied to, removed or dismissed is ignored.
- Anything a batch couldn't score (a request that failed or expired, or a batch that couldn't be sent)
  is scored right away at the normal price.
- The advisor is asked inside a batch too, and over a wider range of scores: 40 to 90 instead of 50 to
  80 (`scoring.batchAdvisorBand` and `scoring.advisorBand`). A consultation costs half in a batch, so
  the wider range comes to about the same advisor spend as a live run, for a second opinion on more of
  the close calls.
- A local model ignores `--batch`: it's free already.

### Archiver

Each run reads the email that arrived since the last one (the first run goes back to your earliest
application, at most 90 days):

1. **Sender and subject only.** Alerts, security codes and newsletters are skipped. An email is read if
   its subject is about an application or interview (English or Hebrew), or it comes from a company you
   applied to, an applicant tracking system (Greenhouse, Lever, Comeet…), LinkedIn's or Indeed's
   application mail, or a job board you apply through (Drushim, JobMaster, AllJobs, ZipRecruiter).
   The boards' job alerts ("הסוכן החכם", "משרות חדשות"…) are still skipped. The first run after a board
   is added goes back once over its mail from the last 90 days.
2. **Sorting.** A receipt that says nothing more than that your application arrived is recognised
   without a model, as are LinkedIn's and Indeed's own "your application was sent" notices. "Thanks
   for applying" opens rejections and invitations as often as receipts, so an email that goes on to
   mention a decision, a request or a next step (unfortunately, filled, interview, assignment, offer,
   on hold…, in English or Hebrew) is read by the model like the rest. Everything else
   goes to the local model, which answers: confirmation, viewed, rejection, assessment, interview,
   offer, update, or not about an application. It also gives the company, the role, a one-line summary,
   and anything you're asked to do ("pick a slot by Thursday").
3. **Matching.** Each reply is filed under the application at the same company, then the closest title.
   The same job sent through LinkedIn and the company site counts as one application. A reply with no
   application to file under (you applied yourself, and nothing recorded it) creates one: a
   confirmation, a rejection, an assessment, an interview or an offer all mean you applied, so the
   application is recorded from the email, dated by it, as sent **from your email** (or on **Drushim**,
   **JobMaster**, **AllJobs** or **ZipRecruiter** when the board's own confirmation says so, which gives
   each its own row under "By how you applied" in Stats), and counts in the stats like any other. Only a
   reply naming a company or a role can be recorded; the rest stay listed as unmatched in the report.
4. **Report.** The **Stats** tab on the review page and `data/applications-report.md`: applied,
   waiting, assessment, interview, offer and rejected counts; how many applications were sent with this
   tool and how many by you (the other figures cover both); response rate; how many reached an
   interview; average days to a reply; applications with no reply after 14 days; and each application's
   furthest stage ("Rejected after interview"), replies and to-dos.

Every email it reads is recorded in `responses`, so none is read twice. If Ollama is down, the run stops
and that email is read on the next run. An email the model doesn't answer within two minutes is set
aside and tried again on later runs, and the run goes on to the next one, so one slow email never holds
up the rest; two timeouts in a row mean Ollama itself is stuck, and the run stops there. An email that
still can't be read after 5 tries (3 for an answer that can't be used) isn't dropped: it is filed
under its application as an update, "The local model couldn't read this email", with a to-do to open
it yourself. **Check email now** on the Applied tab runs it right away.

To go back over mail already passed:

```bash
npm run archive -- --recheck 30
```

It looks again at the last 30 days: emails nothing was recorded for are read, emails filed as unread
are tried again, and confirmations that the rules filed without the model are read again by today's
rules. One that turns out to be a rejection, an assessment, an interview, an offer or an update is
corrected in place, under the same application. It ends by saying how many it read again, how many
changed, and how many the model didn't answer in time; run it again to retry those. An email the model
has read once is not read again, so each run picks up where the last one stopped.

### Tailor

1. **Draft.** Claude selects and rewords highlights from your CV for this posting, picks skills, writes
   a headline, summary and cover letter, and lists requirements your CV doesn't show. Bullets follow the
   conventions technical recruiters expect: an active past-tense verb first, no pronouns and no
   "Responsible for", the result up front when your highlight states one (never a suggested number),
   digits for numbers, no adverbs that praise the work, at most two lines. Skills your chosen bullets
   show are preferred over ones that appear nowhere else on the page.
2. **Rules.** Bullets must cite real highlight IDs, skills must be yours, every job in your history
   stays, and a reworded line that adds a number or a tool name your CV doesn't contain reverts to your
   exact wording. A name counts as yours in any form your CV has it: "LLM" and "LLMs" are one
   term, and "Claude-based" or "AWS-native" claim nothing a CV mentioning Claude or AWS doesn't, while
   "Kubernetes-based" is still caught when Kubernetes appears nowhere.
3. **Fact-check.** A second call checks every reworded claim and cover-letter paragraph against your CV.
   Unsupported bullets revert to your wording; flagged letter paragraphs get one rewrite and are checked
   again. Anything still unsupported is listed for you, and approving it needs an explicit "send anyway".
4. **Render.** Employers, titles and dates come straight from your CV. Plain one-column templates (what
   ATS parsers read best) are printed to PDF with Chrome. Skills print under the categories your CV
   files them in, the most relevant category first (`cv.groupSkills: false` gives one flat line).
   `cv.sections` sets which sections the CV has and their order; the default is summary, experience,
   projects, skills, education, certifications, languages. Leave `"summary"` out for a CV without one
   (it is still written, for forms that ask for a short introduction), or put `"skills"` or
   `"projects"` ahead of `"experience"`; `"experience"` has to stay.
5. **Fit.** A CV longer than `cv.targetPages` (1 by default) is shortened, weakest parts first, and
   rendered again until it fits: fewer skills, one project, fewer bullets for older roles, a two-sentence
   summary, fewer bullets for the current role, smaller type (never under 10pt, with half-inch margins),
   and only then no project. Nothing is reworded; the report says what was trimmed. Versions you edit
   by hand are never trimmed.
6. **ATS keywords.** Many employers screen with an ATS that matches the posting's exact words. The draft
   also lists the posting's key terms (8–20), and each is checked against the final CV text: **in the
   CV** word for word, **left out** (your CV uses the term, this version doesn't), **in other words**
   (your CV shows it with different wording), or **not in your CV**. Terms the posting doesn't actually
   contain are dropped. Ready to send shows the count ("Keywords 9/14") and the lists, and
   **Redo using the terms your CV backs up** fills in a note for the Tailor. Terms your CV doesn't show
   are never added: the fact-check still applies.
7. **Repeated letters.** Recruiters and AI-screening tools spot mass-produced letters by their repeated
   prose: the same opening, the same closing line, a paragraph with only the company name swapped. The
   writer is shown how your latest five letters to other jobs (in the same language) opened and closed,
   and told to start and end this one differently (`coverLetter.varyFromRecent`; 0 turns it off). Then each
   new letter is compared with your letters to other jobs from the last 90 days (locally, no cost).
   Wording copied from your CV doesn't count, since restating your facts is expected. When 30% of the
   letter, or half of any paragraph, matches one earlier letter, Ready to send says which one and
   offers **Redo with fresh wording**. A repeat of a letter to the same company is marked in red: the
   same people may read both. Redoing the same job never counts as a repeat.
8. **Bullet style.** Each bullet of the finished CV is checked against the writing rules from step 1.
   Ready to send shows "Wording 2" and the bullets with what is off about each. A bullet that is your
   CV's own wording says so (fix it once in your CV); for the rest, **Redo with tighter wording** fills
   in a note for the Tailor. Nothing is rewritten on its own, and it never holds up an application.
9. **PDF text.** An ATS doesn't look at the page: it pulls the text out of the file. So the finished CV
   is read back out of its PDF the way a parser would and compared with what was put on the page:
   every heading, line and bullet has to be there character for character, in reading order (Hebrew is
   stored in the order it is drawn, so there only the characters are compared). Ready to send shows
   "PDF reads as text", or names the lines that don't come through. The templates turn off ligatures
   and contextual glyphs, which some fonts draw with shapes that have no character behind them: with
   one common font (Inter), two of three PDF readers tried lost brackets, dashes and the phone number
   before that.

Each version lands in `data/applications/<job>-<company>/v<N>/`: the PDFs (the file names recruiters
see), HTML versions, `content.json` (edit it, then `npm run tailor -- render <id>`) and `report.md`.
The cover letter can match the posting's language (English, Hebrew or Russian; Hebrew renders
right-to-left): `languages.coverLetter: "match"` in `config/tailor.json`.

### Submitter

It reads forms by their labels, so one Submitter handles Greenhouse, Lever, Ashby, Workable, Comeet and
company-site forms, including iframes and forms behind an "Apply" button. Answers come from, in order:
the tailored PDFs; your **answer bank** in `config/submit.json` (an empty answer means "always ask
me"); policies (demographic questions declined; consent boxes only with `consentToPrivacyPolicies`);
your profile (name, email, phone, city, links); and finally the model, which may copy facts from your CV
and draft short answers like "Why us?". A model answer is used only if it fits the form: a choice must
be one of the field's options and text must fit its length limit. One that doesn't is sent back once,
with the reason, for a second try; if that fails too, the field is left for you. Autocomplete fields
(city, country) are filled by picking from their suggestions, and the form can't be submitted while
it's being filled.

**Security codes:** when a site (Greenhouse, typically) emails a code after you click Submit, the
Submitter reads it from your inbox, enters it and submits again.

**Alert jobs** are applied to on the company's own application page found by the web lookup, never on
LinkedIn or Indeed, and only if that page mentions the job's title.

#### Auto mode

Off until `"autoSubmit": true`. `autoSubmitModelAnswers` says which answers Claude wrote may be sent
without you seeing them first: `none` (every answer must come from your data), `facts` (taken from your
CV; written answers like "Why us?" stop it) or `all`. Each application in **Applied** lists them afterwards. Auto mode
always stops and hands the job to you when:

- a required question is unanswered, or your answer bank says to ask you,
- the page shows a CAPTCHA or a sign-in,
- it can't find a button that says submit or apply, or
- it clicked Submit and saw no confirmation (it never retries: check your email first).

#### Things it will not do

- **Solve CAPTCHAs or use stealth tricks.**
- **Create accounts or sign in.** Workday, iCIMS, Taleo and SuccessFactors are handed to you.
- **Apply on LinkedIn, Indeed or Israeli job boards**: their terms forbid it.

A job whose application is on one of those sites is never attempted. Ready to send marks it
**Apply yourself: LinkedIn** (or Workday, Indeed…), and when you approve it, it goes straight to
**Sending** as "needs you", with **Apply via the alert link**, **Find the company's application page**
and **I applied myself**. No attempt is made or recorded, the Submitter isn't started for it, and later
runs leave it alone. If the company's own application page is found for it, the Submitter takes it from
there like any other job.
- **Apply twice,** or more than `maxPerCompanyPer30Days` (default 2) times to one company in 30 days.

Screenshots of every attempt go to `submission/` in the job's application folder. The browser uses its
own profile in `data/browser-profile`.

## Costs

Measured or estimated with the default models:

| Step | Cost |
|---|---|
| Scoring | about 0.1¢ per job with Haiku 5.5, more with Sonnet; half that with `--batch` |
| Scoring advisor (borderline jobs only) | about 3–7¢ per consultation with Opus 5.5 (the first in a run writes its cache); half that in a batch, which asks over a wider range |
| Web lookup for a shortlisted alert job | about 1–3¢ each with Haiku 5.5 (capped by `enrich.maxPerRun`) |
| Tailoring | about 10–30¢ per application |
| Submitter | a few cents per application, only for questions it answers itself |
| CV upload | about 5¢ |
| Adding a job yourself | 1–3¢ to read it, plus scoring |
| Reading email, security codes, tracking your applications, the Archiver | free |
| Scoring with a local model | free |

Set a monthly spend limit in the [Claude Console](https://platform.claude.com) to cap the total.

## Command reference

```bash
# Scout
npm run scout -- run [--no-score] [--batch] [--open-review]
npm run scout -- list [--status s1,s2] [--all] [--limit N] [--json] [--brief] [--md]
npm run scout -- show <id> | pick <id...> | dismiss <id...> | remove <id...> | reevaluate
npm run scout -- sources | add-source <careers-url> [--company "Name"] [--token T]
npm run scout -- results
npm run scout -- case-study [--out file.md] [--json]
npm run scout -- cv-projects <file.json> [--replace-all]
npm run scout -- cv-link [<name> <url> | <name> --remove]
npm run scout -- cv-check
npm run scout -- watch [--cron "0 8 * * *"]
npm run scout -- compare-scorers [--limit 40]

# Archiver
npm run archive [-- --recheck <days>]

# Evals
npm run eval -- scoring | factcheck | replies | all [--model M] [--limit N] [--rules-only] [--no-advisor] [--quiet]
npm run eval -- compare
npm run eval -- decisions [--no-advisor] [--all] [--model M] [--limit N]

# Tailor
npm run tailor -- run [--job 12,15] [--no-pdf]
npm run tailor -- list | show <id> | open <id> | render <id>
npm run tailor -- approve <id> [--force] | reject <id> [--reason changed_mind] | redo <id> --note "..."

# Submitter
npm run submit -- run [--mode assist|prepare|auto] [--job 12,15]
npm run submit -- list | show <id> | retry <id> | mark-submitted <id> [--note "..."]

# Everything else
npm run review [-- restart]             # the review page (restart: stop all running app processes, start in background)
npm run schedule -- on [HH:MM] [--days sun-thu] [--batch] | status | off
npm run schedule -- archiver on | status | off
npm run graph                           # LangGraph dev server (graph:tunnel for Safari)
```

## Data model

Everything lives in `data/scout.db` (SQLite). The `jobs` table has one row per posting, with a `status`
the agents move forward:

```
discovered ─► filtered_out | duplicate
           ─► queued ─► score_error (retried) | low_score
                     ─► shortlisted ─► selected (you) ─► tailored ─► approved (you or auto) ─► submitted
                                    ─► dismissed (you)   ─► tailor_error            ─► needs_manual | failed
```

Scout only changes statuses up to `shortlisted`. Every change is recorded in `status_history` with who
made it (`scout`, `user`, `tailor`, `submitter`). `applications` keeps every tailored version,
`submissions` every Submitter attempt (fields, sources, screenshots, confirmation), `responses` every
email the Archiver read and what it was, `runs` per-run stats, and `source_health` each board's last
result. `jobs.scored_by` records which model gave each score.

## Project layout

```
src/
  cli.ts                 Scout commands
  config.ts              schemas: preferences, sources, master CV
  types.ts               job schema and status flow
  design/tokens.ts       design tokens: colours, shadows, fonts for the review page, CV and form outline
  decisions.ts           your picks and approvals (shared by the graph and the review page)
  schedule.ts            the launchd schedule
  db/store.ts            SQLite store, migrations, history
  sources/               ATS adapters, alert emails, application confirmations, URL detection
  pipeline/              filters, dedupe, run steps, applied jobs, job age, closed postings, jobs you add
  llm/                   scoring (Claude or Ollama), web lookups for full postings, scorer comparison
  archiver/              reading replies, sorting them, the applications report
  cv/import.ts           CV upload: PDF/Word to the master CV
  cv/certificates.ts     your certificates: validation, storage, what the Tailor sees
  cv/audit.ts            the CV check: wording, numbers, skills
  report/                the case study: every number, counted from the database
  evals/                 the eval suites and their runner (the cases are in evals/ at the top)
  cv/links.ts            the CV's links: portfolio, website, LinkedIn, GitHub
  settings.ts            settings saved from the review page (the shortlist's minimum score)
  tailor/                draft, rules, fact-check, render, bullet style, PDF text check
  submit/                answers, form filling, security codes, modes and records
  graph/graphs.ts        the LangGraph graphs
  review/                the review page (server, page, launcher)
  demo/                  the hosted demo: fictional data, agent stand-ins, one sandbox per visitor
examples/                templates copied by init
evals/                   eval cases: a fictional CV, postings, reworded bullets, emails
test/                    node:test suites and fixtures
```

## Development

```bash
npm test             # node:test
npm run typecheck
```

Tests cover the adapters, email parsing, filters, dedupe, scoring with a fake Claude client, full Scout
runs on an in-memory database, the Tailor's rules and real PDF rendering, the CV import, the case study
on a seeded database, the eval suites with stand-in models (and the rule checks for real), and Submitter
runs in headless Chrome against local pages modeled on Greenhouse (including autocomplete fields and
emailed security codes), Lever, CAPTCHA, sign-in and iframe pages. Browser tests find Chrome on macOS
automatically; elsewhere, point `TAILOR_TEST_BROWSER` at a Chromium binary.

## Hosted demo

The review page has a demo mode for hosting a hands-on copy that anyone can try. It is a separate
showcase, not a way to run your own search:

- **Fictional data.** A made-up candidate (the eval CV in `evals/cv.json`), invented companies, and
  jobs at every stage: scored, tailored, sent, and answered. Your `config/`, `data/` and `.env` are
  never read, and any Claude key or mailbox password in the environment is dropped at start-up.
- **The real pipeline, without the real calls.** Picking, tailoring, approving, sending, Run Scout and
  checking for replies all work. The agents run the project's own code (the Tailor's rule checks,
  keyword coverage and rendering; the store's statuses and history), but each Claude answer is written
  in advance (`src/demo/data.ts`), and nothing opens a browser, reads email or sends an application.
  One tailored application shows the fact-check reverting an overstated bullet.
- **A private copy per visitor.** Each visitor gets their own copy of the data on first use (a
  cookie), so one person's clicks never change what another sees. Copies are removed after 6 idle hours,
  and at most 200 are kept.
- **Only safe actions.** Uploading a CV or certificate, adding a job from a link and other steps that
  would read a visitor's files, call Claude for real or fetch another site are refused before they reach
  any code (`DEMO_ACTIONS` in `src/demo/mode.ts`).

Run it locally:

```bash
DEMO_MODE=true PORT=4100 npm run review     # http://127.0.0.1:4100
```

Deploy it on Render's free plan with the included `render.yaml` and `Dockerfile`: in Render, choose
**New > Blueprint**, connect this repository, and apply. The free plan needs no card and pauses the
service instead of billing; it sleeps after 15 idle minutes and takes about a minute to wake. Don't
add an API key: the demo never needs one.

## Known limitations

- **Live coverage is thin.** The Submitter has completed real Greenhouse applications, but other ATSs
  were tested only against local look-alike pages. Use Prepare or Assist mode on a new site first.
- **The PDF text check reads the file with one parser** (pdf.js). It catches text that isn't in the
  file as characters, or is stored out of order; an employer's ATS may still read a clean file its own
  way, especially right-to-left text.
- **The eval cases are small and hand-labelled.** 38 to 58 cases a suite, written and labelled by
  hand: enough to catch a regression or compare two models, not to quote precise rates. A label can be
  wrong; read a case before trusting a surprising result.
- **The fact-check is a strong filter, not a guarantee,** and the rule checks catch new numbers and tool
  names, not subtler inflation ("built" becoming "led"). Read applications before approving them.
- **Web lookups and alert parsing are heuristic.** A lookup may find nothing, and alert email layouts
  change. A job only on LinkedIn can't be applied to automatically, and its closing can't be detected.
- **Indeed jobs can't be dated:** their IDs don't increase over time.
- **Comeet tokens** must be found by hand to add a company as a board. The Comeet search doesn't need them.
- The Anthropic SDK's structured-output helper doesn't enforce string enums or numeric ranges, so the
  scoring schema uses plain types and `postProcess()` in `src/llm/scorer.ts` enforces them.
