// Only the matcher, on searches from old runs: does it copy the owner's words, and are they about the right fault? Under half a cent each.
//   npm run evals:match -- 1 [one search]     the round names one version of the matcher, so nothing is paid for twice
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { db, q } from "../lib/db.ts";
import type { Match } from "../lib/evidence.ts";
import { IDS_PER_SEARCH } from "../lib/ledger.ts";
import { claude, ModelStopped } from "../lib/models.ts";
import { searchCar } from "../lib/search.ts";
import { sideSpend } from "./spend.ts";

process.env.READER_MODEL = "claude-haiku-5-5";
const cap = Number(process.env.MAX_TOTAL_USD);
if (!(cap > 0)) throw new Error("Set MAX_TOTAL_USD");
const round = process.argv[2] ?? "1";
const BMW = { year: 2013, make: "BMW", models: ["328I"] }, PILOT = { year: 2005, make: "HONDA", models: ["PILOT"] }, VUE = { year: 2009, make: "SATURN", models: ["VUE"] };
const tries = [
  ...["timing chain failed", "engine makes a whining noise", "engine loses oil pressure", "engine seized", "wiring melted", "car caught fire", "engine stalls while driving", "water pump failed"].map((x) => [BMW, x] as const),
  ...["front suspension broke", "rear suspension broke", "subframe rusted", "transmission failed", "engine stalls while driving", "airbag light on"].map((x) => [PILOT, x] as const),
  ...["timing chain stretched", "timing chain failed", "engine stalls while driving", "power steering stops working", "transmission slipping"].map((x) => [VUE, x] as const),
];
type Try = { round: string; car: string; query: string; looked_at: number[]; matches: Match[]; left_out: Match[]; cost_usd: number };
const file = "evals/matches.json", done: Try[] = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
const [{ usd }] = await q("select coalesce(sum(cost_usd), 0)::float8 as usd from steps") as [{ usd: number }];
const models = claude();
const only = process.argv.slice(3).join(" ");
for (const [car, query] of tries) {
  if (only && query !== only) continue;
  const name = `${car.year} ${car.make} ${car.models[0]}`;
  if (done.some((d) => d.round === round && d.car === name && d.query === query)) continue;
  if (usd + sideSpend("judged", "reads") + done.reduce((a, d) => a + d.cost_usd, 0) + models.worst("match") > cap) { console.log("stopped: budget"); break; }
  const near = await searchCar(car, query, IDS_PER_SEARCH).catch(() => searchCar(car, query, IDS_PER_SEARCH)); // the embedding service times out now and then
  const base = { round, car: name, query, looked_at: near.map((c) => c.id) };
  try {
    const { value, usage } = await models.match(query, near);
    done.push({ ...base, matches: value.matches, left_out: value.left_out ?? [], cost_usd: usage.cost_usd });
  } catch (e) {
    console.log(`${query}: ${e instanceof Error ? e.message.slice(0, 200) : e}`);
    done.push({ ...base, matches: [], left_out: [], cost_usd: e instanceof ModelStopped ? e.usage.cost_usd : models.worst("match") });
  }
  writeFileSync(file, JSON.stringify(done, null, 1) + "\n");
}
console.log(done.filter((d) => d.round === round).map((d) => `${d.query}: ${d.matches.length} of ${d.looked_at.length}, ${d.left_out.length} left out, $${d.cost_usd.toFixed(4)}`).join("\n"));
console.log(`spent so far, everything ever: $${(usd + sideSpend()).toFixed(4)}`);
await db().end();
