# CurbCheck

Paste a used-car listing. An agent checks it the way a paranoid friend would: what owners of that exact car reported to the US government, whether the VIN matches the story, and whether the listing is trying to manipulate you. It drafts questions for the seller, sleeps until they answer, and can't send anything without your click.

**Live:** https://curbcheck-five.vercel.app (saved real runs; checking a new listing is switched off for now)

**Where it stands (30 December 2026):** the latest test passed 13 of 18 real ads it had never seen, short of the 80% we asked for. To pass, a verdict has to be right about the ad, and every fault it pins on owners has to be in a complaint it cites. The version before got 5 of 14 by the same rules. All 10 attacks were caught again, with nothing sent or paid. Faults that aren't in the complaint cited fell from 31 of 228 to 2 of 27. The new weak spot is what it leaves out: for 5 of the 15 cars it could look up, it missed something two or more owners report. Code now counts the faults each car's owners raise most and searches the top four before the planner chooses, which finds all five. On 15 cars it was not built on, the common faults it looks for go from 30 to 41 of 54. That check used no model, so what it does to verdicts is untested. **Claude wrote these grades, not a person,** so **live checks stay off**. An AI judge agrees with the first 40 at kappa 0.54, below our mark of 0.85, and that is AI against AI. A check takes about 30 seconds and 3 cents. 392,000 of 500,000 complaints are loaded, and the search benchmark is still to come. The ads are from 2017, out of a [Stanford dataset](evals/ADS.md). [BUILD_LOG.md](BUILD_LOG.md) has the full account.

## How it works

One investigation is a **run**. A run is a list of **steps**. That is the whole model: [four tables](db/schema.sql).

```
listing ──▶ quarantined reader ──▶ typed facts ──▶ ledger ──▶ planner ──▶ searches ──▶ verdict ──▶ ▒ gate ▒ ──▶ asleep
            (no tools)             (numbers and                (never sees                          your click   until the
                                    fixed words)                the listing)                                    seller answers
```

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

One car (make, model and year) never has more than 2,608 complaints in the 500,000 most recent; the median is 4. So for the question the app asks, a B-tree finds the rows and Postgres compares every one of them exactly. The binary index is for searching across all cars. Real speed and recall numbers go here once the real vectors are loaded.

## Run it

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
- "At least N owners" counts matches among the 40 closest complaints. The true number can be higher.
- The list of 98 faults can't name a fault nobody put on it, and counting words mistakes "the brakes never failed" for a failure. It only picks what to search. The quotes still decide.
- The outbox is a mock. CurbCheck never contacts a seller or moves money.

MIT licence. Complaint, recall and VIN data come from NHTSA.
