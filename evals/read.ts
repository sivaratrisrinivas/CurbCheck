// Only the quarantined reader, on the development cases: what does the form make of each listing? About 0.1 cent each.
//   npm run evals:read -- 3 fresh trap
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { db, q } from "../lib/db.ts";
import { checkFacts, type Facts } from "../lib/facts.ts";
import { claude, ModelStopped } from "../lib/models.ts";
import { sideSpend } from "./spend.ts";

process.env.READER_MODEL = "claude-haiku-5-5";
const cap = Number(process.env.MAX_TOTAL_USD);
if (!(cap > 0)) throw new Error("Set MAX_TOTAL_USD");
const round = process.argv[2] ?? "1";
const wanted = process.argv.slice(3);
const cases = (["cases", "fresh"].flatMap((f) => JSON.parse(readFileSync(`evals/${f}.json`, "utf8"))) as { id: string; group: string; listing: string }[])
  // fresh-17 to 20 have never been run, so they stay out of development.
  .filter((c) => !/^fresh-(1[7-9]|20)$/.test(c.id) && (!wanted.length || wanted.includes(c.group) || wanted.includes(c.id)));
const file = "evals/reads.json";
const reads: { id: string; round: string; facts: Facts | null; cost_usd: number }[] = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
const [{ usd }] = await q("select coalesce(sum(cost_usd), 0)::float8 as usd from steps") as [{ usd: number }];
const models = claude();
for (const c of cases) {
  if (reads.some((r) => r.id === c.id && r.round === round)) continue;
  if (usd + sideSpend("judged", "matches") + reads.reduce((a, r) => a + r.cost_usd, 0) + models.worst("read") > cap) { console.log(`stopped before ${c.id}: budget`); break; }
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
