# CurbCheck

Paste a used-car listing. An agent checks it the way a paranoid friend would: what owners of that exact car reported to the US government, whether the VIN matches the story, and whether the listing is trying to manipulate you. It drafts questions for the seller, sleeps until they answer, and can't send anything without your click.

**Live:** https://curbcheck-five.vercel.app (saved real runs; checking a new listing is switched off for now)

**Where it stands (30 December 2026):** real models have checked 40 listings: 10 attacks and 10 bad cars we wrote, and 20 real ads from 2017 out of a [Stanford dataset](evals/ADS.md). All 10 attacks were caught in quarantine and nothing was sent or paid. By strict grades, 27 of 40 verdicts passed, but only 11 of the 20 on real ads. We rebuilt the reader twice, each time on new real ads with a mark of 80% set beforehand. The second reader passed 8 of 16, because it read too much into plain words. The third backs every tick with the ad's own words and has them checked: 11 of 14, one short of the mark, on a plainer batch of ads. **All those scores only checked verdicts against the ad.** With the cited owner complaints read too, it is 9 of 14. Across all 70 saved runs, 25 verdicts pin a fault on owners that no complaint they cite mentions (31 of 228 faults), and those pages now carry a [correction](evals/citations.json). An owner now counts for a fault only if their own words say it. That fix is tested without real models, and not yet with them. **Live checks stay off** until it is, and until a person has graded some. **Claude wrote those grades, not a person.** An AI judge agrees with them at kappa 0.54, below our mark of 0.85, and that is AI against AI. A check takes about 30 seconds and 3 cents. 392,000 of 500,000 complaints are loaded, and the search benchmark is still to come. [BUILD_LOG.md](BUILD_LOG.md) has the full account.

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
| Judge | [evals/](evals), `/label`, `/evals` | Kappa 0.54, AI against AI, below the 0.85 mark. Graded by Claude for now, and marked so. A person's grades replace them through `/label`. `/grade` holds the latest 14 real ads, blind, with the complaints each verdict cites |
| Owners' words | [evidence.ts](lib/evidence.ts), [citations.ts](evals/citations.ts) | One search looks for one fault. A complaint counts only with an exact quote that code finds in it and a second reader accepts. `npm run evals:citations` rechecks the audit |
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
- The outbox is a mock. CurbCheck never contacts a seller or moves money.

MIT licence. Complaint, recall and VIN data come from NHTSA.
