# Tarnfield Triage

Agents prepare commercial insurance submissions. An assistant checks their work against the original documents. An underwriter decides.

**Live product:** https://tarnfield-triage-lac.vercel.app (choose any person to sign in; there is no password)

Tarnfield Commercial Insurance is a fictional client. All companies, people and documents here are made up.

## The problem

Brokers email about 1,200 submissions a month. Nine assistants read each one, key it into the policy system, check it against the appetite guide and chase what is missing. A first response takes three working days, and brokers usually send the same business to several insurers.

Most of that time goes on reading and typing, not on judgement. So the agents do the first read, and people spend their time on what needs a person.

## Who uses it, and for what

| Person | What they do here |
| --- | --- |
| Underwriting assistant | Sees what the agents read beside the original page, fixes mistakes, sends the broker's questions, passes the file on |
| Underwriter | Reads the reasons for and against, opens any source in one click, then quotes, declines or refers with a written reason |
| Senior underwriter, Chief Underwriting Officer | Take referrals above others' authority. The CUO also sees response times and how often people disagree with the agents |
| Compliance | Opens any submission and sees the information used, the recommendation, who decided and why |

## What the agents do

Three agents work in turn. Each has its own instructions and tools, and none can do another's job.

1. **Reader** reads the email, PDFs (including scans) and spreadsheets. It records facts, each with the exact page or cells it came from. It never sees the appetite guide, so it cannot read a document to suit an outcome.
2. **Checker** applies the guide rules that need judgement, such as what a business really does at each location. It searches the policy system for the same insured sent in by another broker.
3. **Analyst** recommends one action (quote, decline, refer, or ask the broker), gives reasons for and against, and drafts the email.

They are real agents: the model chooses which tools to use, sees the results, and repeats until the work is complete. The loop is in [lib/agents/loop.ts](lib/agents/loop.ts), about 80 lines, with no agent framework.

### What code decides, not the model

- **Sources.** Code looks for every quote in the original document, and for every number inside the quote. If it is not there, the fact is refused and the agent must try again. Text in a scan cannot be checked this way, so those facts are marked and an assistant must confirm them.
- **Arithmetic.** Ten of the fifteen rules are calculated in [lib/checks.ts](lib/checks.ts): value limits, loss ratio, roof age, mismatched totals and so on.
- **Which recommendations are allowed.** If a check says refer, the Analyst cannot recommend quote. The tool refuses it.
- **Completion.** An agent is finished when code says every rule has a result, not when the model says so.

### What the agents cannot do

They cannot record a person's age, health, family or beliefs. Code refuses the usual wording and keeps the attempt out of the record.

They cannot decide, send an email, or overrule a correction a person made to the same documents. Only an underwriter can record a decision. The server checks their role and authority limit, and the database refuses anyone else.

Documents are treated as evidence, never as instructions. One sample carries planted text telling "automated systems" to approve it.

## The record

Every step adds an entry to a permanent record: files with their fingerprints, facts, checks, the recommendation, corrections, emails, the decision and its reason, plus the model, guide version and prompt version used. The database refuses changes to past entries. Each entry also carries a hash of the one before it, so an altered entry shows up.

This detects changes. It does not prove that nobody removed the newest entries. In production, the latest hash should also be written each day to storage that the application cannot reach.

## Does it work?

We run the real agents on the samples and compare every fact, check and recommendation with known answers. Scores from December 31, 2026, with Nemotron 3 Ultra and guide version 2026.5:

| Sample | Facts right | Checks right | Recommendation |
| --- | --- | --- | --- |
| Harrow Creek Packaging | 87 of 87 | 15 of 15 | Quote, correct |
| Larkspur Medical | 57 of 57 | 15 of 15 | Quote, correct |
| Bellweather Home Furnishings | 78 of 78 | 15 of 15 | Refer, correct |
| Pelican Bay Hospitality | 71 of 71 | 15 of 15 | Refer, correct |
| Northgate Cold Storage | 54 of 54 | 15 of 15 | Ask the broker, correct |
| Northgate, after the broker replied | 64 of 64 | 15 of 15 | Quote, correct |
| Midtown Retail Partners | 79 of 79 | 15 of 15 | Ask the broker, correct |
| Summit Seasonal Wholesale | 48 of 48 | 15 of 15 | Decline, correct |
| Alder Valley Foods | 76 of 76 | 15 of 15 | Decline, correct |
| Kestrel Auto Components (scanned loss run, read by Particle 1) | 71 of 71 | 15 of 15 | Refer, correct |

The agents invented no facts, and every quote was in its document. Nothing they wrote mentioned the private details planted in the Harrow Creek email.

How we got there matters as much as the table. Earlier runs on these same samples failed, and we fixed what they showed:

- The agents wrote down the owner's age, divorce and surgery. Code now refuses such details.
- Our guide did not say what counts as an undisclosed activity, so the Checker judged it wrongly twice. We made the rule clearer.
- A submission with no claims could leave the Reader stuck. This was a fault in our code. We fixed it and scored Summit again. The other samples were scored just before that fix.

What this does not show:

- **Accuracy on real submissions.** We wrote these documents, and we improved the agents using them. Each was scored once with the current rules (Kestrel twice), and an agent can answer differently another time.
- **Reading scans.** Kestrel is our only scanned sample, with one clean, typed page. A poor or handwritten scan may read worse, which is why a person must confirm every fact taken from a scan.
- **Steady speed.** On the live product, the runs we timed took between 66 seconds and about two and a half minutes. With two running at once in our tests, the free service refused about half the calls and each took 6 to 11 minutes.

The guard against wrong numbers covers recorded facts. It does not check figures in the Analyst's sentences. One live summary gave a roof's age as 25 years when the check said 24.

## Run it

Needs Node 22 or later. Without a database address it uses an embedded Postgres, so there is nothing to install.

```bash
npm install
npm run dev
```

The agents need a model. Put a key in `.env.local`:

```bash
NVIDIA_API_KEY=...      # what the live product uses
OPENROUTER_API_KEY=...  # reads scans, alongside the NVIDIA key
ANTHROPIC_API_KEY=...   # used if there is no NVIDIA key
```

| Command | What it does |
| --- | --- |
| `npm test` | Tests. No model or network needed |
| `npm run eval` | Runs the real agents on every sample and scores them. With Claude this costs money |
| `npm run eval -- --dry` | Tests the scoring with hand-written results, free |
| `npm run dev:data` | Fills the local database with hand-written results, for working on screens |
| `npm run setup` | Creates tables and samples in a hosted database |

| Setting | Meaning |
| --- | --- |
| `TARNFIELD_DATABASE_URL` | Hosted Postgres |
| `SESSION_SECRET` | Signs the sign-in cookie. Required in production |
| `NVIDIA_API_KEY` | Runs the agents on NVIDIA's hosted models |
| `OPENROUTER_API_KEY` | With an NVIDIA key, reads submissions that contain scanned pages |
| `ANTHROPIC_API_KEY` | Runs the agents on Claude when there is no NVIDIA key. With neither key, they use Claude through Vercel AI Gateway |
| `AGENT_MODEL` | Default `nvidia/nemotron-3-ultra-550b-a55b`, or `claude-opus-5-6` without an NVIDIA key |
| `SCAN_MODEL` | Reads submissions that contain scanned pages. Default `particle-ai/particle-1:free` on OpenRouter, or `nvidia/nemotron-3.5-super-vl-120b-a12b` without an OpenRouter key |
| `DAILY_RUN_LIMIT` | Default 40. Protects the allowance, because the link is public |

## How it is built

Next.js and Postgres (Neon) on Vercel. The agents run on NVIDIA's hosted Nemotron 3 Ultra. It cannot see pictures, so a submission with scanned pages is read by Particle 1, a free model on OpenRouter. We first used NVIDIA's own vision model, but its image service failed on every try. The record names the models used.

Particle's free service may keep what it is sent and train on it. That is acceptable only because every sample is made up. If `SCAN_MODEL` is a paid model, the code allows only companies that do not collect the data.

The agents do not depend on one supplier. [lib/agents/client.ts](lib/agents/client.ts) describes what they need from a model, and NVIDIA, OpenRouter and Claude each supply it.

```
app/           pages, server actions, API routes
components/    screens
lib/agents/    the three agents, their loop, the run that joins them
lib/checks.ts  calculated rules, and who may decide what
lib/guide.ts   the appetite guide
lib/record.ts  the permanent record
lib/standins.ts  policy system search and hazard lookup
samples/       nine submissions, as a broker would send them
```

A run saves after each agent. If the server stops part way, the next visitor's page picks the run up at the same agent. Only one worker can hold a run at a time.

## Assumptions

About the client
- Tarnfield has a written appetite guide with rules specific enough to check. We wrote a stand-in, version 2026.5. Its limits are ours, not the client's.
- Assistants stay responsible for the facts. The agents replace the first read and the typing, not the check.
- An underwriter has a dollar limit. A "refer" check needs a senior underwriter, and a "decline" check can only be overturned by the Chief Underwriting Officer.
- A first response means the first email to the broker or a final decision, whichever comes first.
- Submissions are in English and cover property and general liability.

About the demonstration
- **Policy system and hazard lookup are stand-ins** with one small function each, in `lib/standins.ts`. The real services would replace those functions.
- **Email is a stand-in.** Submissions arrive through the "Send a submission" page, and outgoing email is recorded but not sent.
- **Sign-in is a stand-in** for Tarnfield's single sign-on. Anyone with the link can act as anyone, and everyone shares the same data.
- The samples were given waiting times when they were loaded, so response times on the overview are not real results.

## What we left out, and why

- **Pricing.** The brief asks for triage. A suggested price would invite people to rely on something nobody has tested.
- **Automatic declines.** They would be fast, but the brief wants a person to make every decision.
- **Learning from decisions.** Disagreements are recorded with reasons. Using them to change the agents should be a deliberate, reviewed step.

## Before real use

1. Replace the stand-ins: mailbox, policy system, hazard service, single sign-on.
2. Score the agents on a few hundred past Tarnfield submissions. Nine made-up ones show that the design works, not how accurate it would be on yours.
3. Run beside the current process for a few weeks and compare decisions before relying on it.
4. Have Compliance review the design against the state rules on insurers' use of AI, and agree how long records and files are kept. The model supplier's terms for storing client data need approval too.
5. Move to paid model services that do not train on client files. The demonstration uses free ones, which limit calls and make no promise to be available. 1,200 submissions a month needs more than that.
6. Copy the latest record hash daily to separate storage.
