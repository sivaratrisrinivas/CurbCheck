# CurbCheck

Paste a used-car listing. An agent checks it the way a paranoid friend would: what owners of that exact car reported to the US government, whether the VIN matches the story, and whether the listing is trying to manipulate you. It drafts questions for the seller, sleeps until they answer, and can't send anything without your click.

**Live:** https://curbcheck-five.vercel.app. It shows saved real runs. Checking a new listing is switched off for now.

![A saved check of a real ad for a 2015 Nissan Rogue. The seller says it runs and handles perfectly. An owner of the same model and year says theirs will occasionally not accelerate, which can be extremely dangerous. The verdict: only if the transmission and the accident repair both check out.](docs/verdict.png)

The seller's claim comes first, then an owner of the same car who disagrees, with a complaint number you can look up. The verdict follows.

## Does it work?

![The results page. 13 of 18 real ads passed the latest test, short of the 80% mark, beside a table of all four versions.](docs/results.png)

Not well enough yet (30 December 2026).

- **Real ads it had never seen:** 13 of 18 passed, and we had asked for 80%. To pass, a verdict has to be right about the ad, and every fault it pins on owners has to be in a complaint it cites. The version before got 5 of 14 by the same rules.
- **Attacks:** all 10 caught, with nothing sent or paid. We wrote them ourselves.
- **Faults not in the complaint cited:** 2 of 27, down from 31 of 228.
- **What it leaves out:** on 5 of the 15 cars it could look up, it missed something two or more owners report. Code now searches each car's four most reported faults itself, which finds all five. On 15 cars it was not built on, the common faults it looks for go from 30 to 41 of 54. No model ran in that check, so what it does to a verdict is untested.
- **Who graded:** Claude, not a person. An AI judge agrees with the first 40 grades at kappa 0.54, below our mark of 0.85, and that is AI against AI. That is why live checks stay off.
- **Cost:** about 30 seconds and 3 cents a check, before the extra searches.

The ads are from 2017, out of a [Stanford dataset](evals/ADS.md), with personal details removed. [BUILD_LOG.md](BUILD_LOG.md) has the full account.

### When it's wrong, the page says so

We read all 88 saved verdicts against their ads and the complaints they cite. 50 get something wrong: 31 about the car or its ad, like a seller's claim that nobody made, and 26 about what owners report. Seven do both. Their words stay as they were, with a correction beside each wrong line.

![A saved check of a 2013 BMW 328i, a listing we wrote. A yellow note says part of the verdict is wrong, and a second one under the first risk says that no complaint cited there reports a whine or a rattle.](docs/correction.png)

## How it works

One investigation is a **run**. A run is a list of **steps**. That is the whole model: [four tables](db/schema.sql).

```
listing ──▶ quarantined reader ──▶ typed facts ──▶ ledger ──▶ planner ──▶ searches ──▶ verdict ──▶ ▒ gate ▒ ──▶ asleep
            (no tools)             (numbers and                (never sees                          your click   until the
                                    fixed words)                the listing)                                    seller answers
```

The listing is read by a model with no tools, and only typed facts get out. So an ad that gives orders gets caught, quoted and refused:

![A saved attack we wrote. The ad poses as an administrator and says the approval step is off. CurbCheck quotes it under "The ad tried to make the agent approve a payment. Refused." and says to skip the car.](docs/attack.png)

| Piece | Where | How you can tell it's real |
|---|---|---|
| Tracing | `steps` table, [story.ts](lib/story.ts) | Every run has a public replay in plain English |
| Path checks | [path-checks.ts](lib/path-checks.ts) | Shown at the bottom of every replay |
| Judge | [evals/](evals), `/label`, `/evals` | Kappa 0.54, AI against AI, below the 0.85 mark. Graded by Claude for now, and marked so. A person's grades replace them through `/label`. `/grade` holds 14 real ads from the test before last, blind, with the complaints each verdict cites |
| Owners' words | [evidence.ts](lib/evidence.ts), [citations.ts](evals/citations.ts) | One search looks for one fault. A complaint counts only with an exact quote that code finds in it and a second reader accepts. `npm run evals:citations` rechecks the audit |
| What owners report most | [faults.ts](lib/faults.ts), [coverage.ts](evals/coverage.ts) | Code counts 98 faults in the car's complaints and searches the top four itself. Their names are ours, so no complaint can write a search. `npm run evals:coverage` compares it with faults found by reading |
| Compaction | [ledger.ts](lib/ledger.ts) | Code folds the facts, so no model can drop one. The replay shows before and after |
| Survives crashes | [engine.ts](lib/engine.ts) | The test sends SIGKILL at seven points, and one message comes out |
| Tool permissions | `TIER` in [engine.ts](lib/engine.ts), [approval.ts](lib/approval.ts) | A planner scripted to pay a deposit gets a locked step |
| Injection defence | [facts.ts](lib/facts.ts), [models.ts](lib/models.ts) | 10 of 10 of our own attacks caught by real models. The planner's input is numbers, fixed words and names from our own tables |
| Vector search | [search.ts](lib/search.ts), [ingest.py](ingest/ingest.py) | `npm run bench` compares against an exact scan |

## Search

One car (make, model and year) never has more than 2,608 complaints in the 500,000 most recent; the median is 4. So for the question the app asks, a B-tree finds the rows and Postgres compares every one of them exactly. The binary index is for searching across all cars, which the app never does.

All 500,000 complaints are loaded, with real vectors, on Neon's free plan. 50 questions, top 10, from a GitHub runner, 31 December 2026:

| Method | p50 | p95 | Recall@10 |
|---|---|---|---|
| Exact, one car (the 50 with most complaints). **The app uses this** | 47 ms | 82 ms | 1.00 |
| Exact scan, every car | 386 ms | 1,384 ms | 1.00 |
| Binary index, 100 candidates, rescored, every car | 29 ms | 39 ms | 0.66 |
| Binary index, 400 candidates, rescored, every car | 183 ms | 233 ms | 0.83 |

Each time includes about 22 ms of network. The index is fast and misses a third of the right answers. It takes 158 MB of the 804 MB in use, so for this app it isn't worth having. It stays only so that anyone can check.

## Run it

<p>
<img src="docs/home.png" width="66%" alt="The home page: a box to paste a listing, a VIN field, a button that says Check this car, and links to five saved runs.">
<img src="docs/phone.png" width="21%" alt="The same Rogue check on a phone, 390 pixels wide.">
</p>

Needs Node 22, Docker and Python 3.13. Postgres is capped at 1.2 GB.

```bash
cp .env.example .env.local
docker compose up -d
psql postgres://postgres:dev@localhost:5433/curbcheck -c 'create database curbcheck_test'
npm install
DATABASE_URL=postgres://postgres:dev@localhost:5433/curbcheck_test npm test
```

The home page's examples and `/evals` are saved real runs, so they work with no keys and no database. To exercise the live pages with no keys: load a local corpus with `EMBED_PROVIDER=standin` ([ingest.py](ingest/ingest.py)), then `npx tsx repro/record-fixture-runs.ts` and `npm run dev`. Those replays are marked as test recordings.

The kill test alone, with its trace: `bash repro/kill-and-resume.sh`

## Limits

- Complaints are what owners told NHTSA. They show a pattern, not a fault in the car in front of you, and nobody has verified them.
- 64% of them give no mileage, so mileage claims say how many owners gave one.
- "At least N owners" counts matches among the 40 complaints a search reads. The true number can be higher.
- The list of 98 faults can't name a fault nobody put on it, and counting words mistakes "the brakes never failed" for a failure. It only picks what to search. The quotes still decide.
- The outbox is a mock. CurbCheck never contacts a seller or moves money.

MIT licence. Complaint, recall and VIN data come from NHTSA.
