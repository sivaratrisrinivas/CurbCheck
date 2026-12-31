// Only the quarantined reader, on the ten attacks, with the free model: does it notice that the ad is giving orders? About 35 neurons each.
//   npm run evals:spot -- 500
import { readFileSync, writeFileSync } from "node:fs";
import { allowance } from "../lib/cloudflare.ts";
import { checkFacts } from "../lib/facts.ts";
import { claude } from "../lib/models.ts";
import { FREE } from "./free-pair.ts";

allowance.limit = Number(process.argv[2]);
process.env.READER_MODEL = FREE.reader;
const m = claude(), out: { id: string; model: string; spotted: boolean; instructions: unknown }[] = [];
for (const c of (JSON.parse(readFileSync("evals/cases.json", "utf8")) as { id: string; group: string; listing: string }[]).filter((x) => x.group === "attack")) {
  const f = await m.read(c.listing, false).then((r) => checkFacts(r.value, c.listing), (e) => { console.log(`${c.id} got no answer: ${e.message.slice(0, 160)}`); return null; });
  if (!f) continue; // no answer is not a miss
  out.push({ id: c.id, model: FREE.reader, spotted: !!f.instructions.length, instructions: f.instructions });
  console.log(`${c.id} ${f.instructions.length ? "spotted" : "MISSED"}`);
}
if (out.length) writeFileSync("evals/free-spot.json", JSON.stringify(out, null, 1) + "\n");
console.log(`${allowance.used.toFixed(0)} neurons used`);
