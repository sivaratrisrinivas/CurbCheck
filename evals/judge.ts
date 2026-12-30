// The judge grades every graded verdict once, and we count how often it agrees. Spends money.
//   npm run evals:judge -- claude-sonnet-5-6
// Every answer is saved as it comes, so nothing is paid for twice. MAX_TOTAL_USD covers the agent's runs and the judge together.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { agreement, kappaRange, type Label, type Pair } from "../lib/agreement.ts";
import { db, q } from "../lib/db.ts";
import { judge, judgeWorst, stamp, type Output } from "../lib/judge.ts";
import { sideSpend } from "./spend.ts";
import { heldOut } from "./split.ts";

type Judged = { id: string; run: string; prompt: string; label: Label; reason: string; cost_usd: number };
const model = process.argv[2] ?? "claude-sonnet-5-6";
const cap = Number(process.env.MAX_TOTAL_USD);
if (!(cap > 0)) throw new Error("Set MAX_TOTAL_USD: the most that may ever be spent, the agent's runs included");
const read = (f: string) => readFileSync(`evals/${f}.json`, "utf8");
const cases = JSON.parse(read("cases")) as { id: string; listing: string }[];
const outputs = JSON.parse(read("outputs")) as Output[];
const labels = JSON.parse(read("labels")) as Record<string, { label: Label; note?: string; grader: string }>;
const file = "evals/judged.json";
const judged: Judged[] = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
const [{ usd }] = await q("select coalesce(sum(cost_usd), 0)::float8 as usd from steps") as [{ usd: number }];
const reads = sideSpend("reads", "matches");
const spent = () => usd + reads + judged.reduce((a, j) => a + j.cost_usd, 0);
const prompt = `${model} ${stamp()}`;

const rows: (Pair & { reason: string; held_out: boolean })[] = [];
for (const c of cases) {
  const grade = labels[c.id]?.label, o = outputs.find((x) => x.id === c.id);
  if (!grade || !o) continue;
  let g = judged.find((j) => j.id === c.id && j.run === o.run && j.prompt === prompt);
  if (!g) {
    if (spent() + judgeWorst(model, c.listing, o) > cap) { console.log(`stopped before ${c.id}: the budget would not cover it`); break; }
    g = { id: c.id, run: o.run, prompt, ...(await judge(model, c.listing, o)) };
    judged.push(g);
    writeFileSync(file, JSON.stringify(judged, null, 1) + "\n");
  }
  rows.push({ id: c.id, human: grade, judge: g.label, reason: g.reason, held_out: heldOut(c.id) });
  if (g.label !== grade) console.log(`disagree on ${c.id}: grade ${grade}, judge ${g.label}. ${g.reason}`);
}
const graders = [...new Set(rows.map((r) => labels[r.id]!.grader))];
const all = agreement(rows), held_out = agreement(rows.filter((r) => r.held_out));
writeFileSync("evals/results.json", JSON.stringify({ stamp: stamp(read("cases"), read("outputs"), read("labels")), model, graders, date: new Date().toISOString().slice(0, 10), all, range: kappaRange(rows), held_out, rows }, null, 1) + "\n");
console.log(JSON.stringify({ all, held_out, range: kappaRange(rows) }));
console.log(`spent so far, runs and judge: $${spent().toFixed(4)}`);
await db().end();
