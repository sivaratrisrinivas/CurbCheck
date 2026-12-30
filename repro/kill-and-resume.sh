#!/usr/bin/env bash
# Kills a real worker process at six points, then again right after the message goes out, and prints the trace.
# The AI models are scripted; Postgres, the processes and the SIGKILLs are real. Needs a database named *_test.
set -euo pipefail
cd "$(dirname "$0")/.."
export DATABASE_URL="${DATABASE_URL:-postgres://postgres:dev@localhost:5433/curbcheck_test}"
exec node --import tsx --input-type=module -e '
import { spawnSync } from "node:child_process";
const { createRun, getSteps, approve } = await import("./lib/engine.ts");
const { mint } = await import("./lib/approval.ts");
const { q, db } = await import("./lib/db.ts");
const { LISTING, passTime, resetDb } = await import("./test/helpers.ts");
await resetDb();
const id = await createRun(LISTING, null);
const work = (at) => { const r = spawnSync(process.execPath, ["--import", "tsx", "test/worker.ts", id], { env: { ...process.env, KILL_AT: at } }); console.log((at || "(left alone)").padEnd(38), r.signal ?? `exit ${r.status}`); };
for (const at of ["read_listing:started", "read_listing:done_not_saved", "decode_vin:started", "count_complaints:done_not_saved", "search_complaints:started", "write_verdict:done_not_saved", ""]) { work(at); await passTime(id); }
const s = (await getSteps(id)).at(-1); await approve(id, s.seq, mint(id, s.seq, s.input)); console.log("\nthe buyer clicks send\n");
work("send_seller_message:done_not_saved"); await passTime(id); work("");
console.log("\nseq  step                  status  tries"); for (const x of await getSteps(id)) console.log(String(x.seq).padStart(3), "", x.name.padEnd(21), x.status.padEnd(7), x.attempt);
const [{ n }] = await q("select count(*) n from outbox"); console.log(`\nmessages in the outbox: ${n}`); await db().end(); process.exit(n === 1 ? 0 : 1);
'
