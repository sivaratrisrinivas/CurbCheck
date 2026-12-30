# Build log

## 30 December 2026

### Checked before building
- **Complaint file:** `FLAT_CMPL.zip`, 381 MB, 1.64 GB unzipped, 2,283,694 rows, 51 tab-separated columns, UTF-8, no header. One row per *component*, so 2.28M rows are 1.62M vehicle complaints. The description column stops at 2,048 characters. Columns 50 and 51 were added in April 2026, so older parsers that expect 49 break.
- **Mileage:** 64% of the 500,000 we keep have none. "At this mileage" is only sayable for the rest.
- **vPIC:** errors arrive as HTTP 200 with an `ErrorCode`. Code 1 is a wrong check digit.
- **Recalls API:** "no recalls" is an HTTP **400** with an empty list. Treating it as an error would break every clean car.
- **The example in the brief is wrong:** none of the 48 complaints about the 2016 BMW 328i mention a timing chain. It is the 2013 (38 of 175 mention the chain or its guides), so the demo uses that one.
- **Free tiers:** Supabase allows 500 MB, Neon 1 GB. 500,000 complaints with 256-number vectors and both indexes measured 796 MB. Neon it is. 768-number vectors would have needed about 1.4 GB.
- **Vercel's free cron runs once a day**, so a cron can't be the worker.

### Decisions
- **Four tables.** An approval is a step going from locked to running, so it needs no table. Labels live in a file you commit.
- **The queue is drained by whoever is around:** the request that made the work, the replay page while someone watches, and a daily sweep. No always-on worker, and nothing polls, so the database sleeps when nobody is using it.
- **The first four steps are fixed; the model chooses after that.** Reading, VIN, recalls and the complaint count always happen, so paying a model to decide that buys nothing.
- **Compaction is code, not a model.** Facts fold into the ledger as each step finishes. A summary can lose a complaint ID; a list can't. It also costs nothing.
- **Quarantine covers complaints too.** They are also text from strangers. A tool-less reader returns matching IDs, code drops any ID it wasn't shown, and the counts come from code.
- **Names can't carry an attack.** A listing's "model name" is only used to look up one of our own names, and the planner sees ours.
- **The public replay can't approve.** Only the browser that started the run can, with a token tied to those exact words, for ten minutes, once.
- **Cron has no password.** All it can do is finish queued work under the same spending caps.

### Still open: is the vector index worth having?
The biggest single car has 2,608 complaints (2018 Ram 2500) and the median car has 4. With a make, model and year filter, an exact comparison of every row is simple and misses nothing. The binary index only helps when searching across all cars, which the app never does. With **stand-in vectors** (word hashing, no meaning) the plumbing works end to end, but those recall numbers say nothing about real ones, so they are not reported here. To be settled with real vectors.

### Tried and changed
- Loading rows first and adding vectors by UPDATE leaves a dead copy of every row. Fine locally, fatal on a 1 GB plan. Rows are now written once, with their vector.
- Compressing complaint text (`toast_tuple_target = 256`) saves space for nothing.
- Building the HNSW index with 300 MB of build memory spilled at 434,591 rows and took four minutes.
- A test that removes the outbox's unique key and repeats the crash sends **two** messages. That is how we know the kill test can fail.

### Tests
12 engine tests against real Postgres, 5 ingestion tests. AI models are scripted in all of them.

### First real vectors
- 1,000 newest complaints embedded with `embeddinggemma-2` and loaded into Neon: 194,310 tokens, about 30 neurons. All 1,000 vectors have length 1 and match their stored signs. "Sunroof shattered while driving", "battery drains overnight" and "brakes failed" each return complaints about exactly that.
- 194 tokens a complaint, so 500,000 need about 97M tokens or 15,000 neurons: two free days.
- A Cloudflare token limited to Workers AI can't look up its own account, so the account ID has to be a setting.

### Not done
- The rest of the vectors, the real search benchmark, and the five problem cars.
- Any call to a real model: the ten attacks, cost per run, the judge.
- 20 real listings and the 40 hand labels.
- Deployment.
