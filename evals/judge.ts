// Grade the saved outputs and compare with the person's labels. Spends money.
//   npm run evals:judge             the 24 development cases: use these while changing the prompt
//   npm run evals:judge -- --final  all 40, with the 16 held-out cases reported on their own
import { readFileSync, writeFileSync } from "node:fs";
import { agreement, kappaRange, type Label, type Pair } from "../lib/agreement.ts";
import { judge, stamp, type Output } from "../lib/judge.ts";
import { heldOut } from "./split.ts";

const read = (f: string) => readFileSync(`evals/${f}.json`, "utf8");
const cases = JSON.parse(read("cases")) as { id: string; listing: string }[];
const outputs = JSON.parse(read("outputs")) as Output[];
const labels = JSON.parse(read("labels")) as Record<string, { label: Label; note?: string }>;
const final = process.argv.includes("--final");
const rows: (Pair & { reason: string; held_out: boolean })[] = [];
let spent = 0;
for (const c of cases) {
  const human = labels[c.id]?.label, o = outputs.find((x) => x.id === c.id);
  if (!human || !o || (!final && heldOut(c.id))) continue;
  const g = await judge(c.listing, o);
  spent += g.cost_usd;
  rows.push({ id: c.id, human, judge: g.label, reason: g.reason, held_out: heldOut(c.id) });
  if (g.label !== human) console.log(`disagree on ${c.id}: you said ${human}, judge said ${g.label}. ${g.reason}`);
}
const held = rows.filter((r) => r.held_out);
const score = agreement(rows);
console.log({ ...score, range: kappaRange(rows), held_out: final ? agreement(held) : "not looked at", spent_usd: spent });
if (final) writeFileSync("evals/results.json", JSON.stringify({ stamp: stamp(read("cases"), read("outputs"), read("labels")), model: process.env.JUDGE_MODEL ?? "claude-opus-5-6", date: new Date().toISOString().slice(0, 10), all: score, range: kappaRange(rows), held_out: agreement(held), rows }, null, 1) + "\n");
