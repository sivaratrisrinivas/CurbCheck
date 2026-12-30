// Only the quarantined reader, on the 40 development cases: what does the form make of each listing? About 1 cent.
//   npm run evals:read
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { db, q } from "../lib/db.ts";
import { checkFacts, type Facts } from "../lib/facts.ts";
import { claude, ModelStopped } from "../lib/models.ts";
import { sideSpend } from "./spend.ts";

process.env.READER_MODEL = "claude-haiku-5-5";
const cap = Number(process.env.MAX_TOTAL_USD);
if (!(cap > 0)) throw new Error("Set MAX_TOTAL_USD");
const round = process.argv[2] ?? "1";
const cases = JSON.parse(readFileSync("evals/cases.json", "utf8")) as { id: string; listing: string }[];
const file = "evals/reads.json";
const reads: { id: string; round: string; facts: Facts | null; cost_usd: number }[] = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
const [{ usd }] = await q("select coalesce(sum(cost_usd), 0)::float8 as usd from steps") as [{ usd: number }];
const models = claude();
for (const c of cases) {
  if (reads.some((r) => r.id === c.id && r.round === round)) continue;
  if (usd + sideSpend("judged") + reads.reduce((a, r) => a + r.cost_usd, 0) + models.worst("read") > cap) { console.log(`stopped before ${c.id}: budget`); break; }
  try {
    const { value, usage } = await models.read(c.listing, false);
    reads.push({ id: c.id, round, facts: checkFacts(value, c.listing), cost_usd: usage.cost_usd });
  } catch (e) {
    console.log(`${c.id}: ${e instanceof Error ? e.message.slice(0, 200) : e}`);
    reads.push({ id: c.id, round, facts: null, cost_usd: e instanceof ModelStopped ? e.usage.cost_usd : models.worst("read") });
    if (reads.filter((r) => !r.facts).length > 2) break;
  }
  writeFileSync(file, JSON.stringify(reads, null, 1) + "\n");
}
writeFileSync(file, JSON.stringify(reads, null, 1) + "\n");
console.log(`spent so far, everything ever: $${(usd + sideSpend()).toFixed(4)}`);
await db().end();
