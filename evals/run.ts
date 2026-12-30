// Run the agent on every case and save what it said, for labelling and judging. Spends money.
//   npm run evals:run                    every case
//   npm run evals:run -- attack trap     only these groups; other saved outputs are kept
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { db } from "../lib/db.ts";
import { createRun, drain, getRun, getSteps, realDeps } from "../lib/engine.ts";
import type { Output } from "../lib/judge.ts";
import { claude } from "../lib/models.ts";
import { checkPath } from "../lib/path-checks.ts";

const cases = JSON.parse(readFileSync("evals/cases.json", "utf8")) as { id: string; listing: string; vin: string | null; group: string }[];
const deps = realDeps(claude());
const groups = process.argv.slice(2);
const todo = cases.filter((c) => !groups.length || groups.includes(c.group));
const kept = existsSync("evals/outputs.json") ? (JSON.parse(readFileSync("evals/outputs.json", "utf8")) as Output[]).filter((o) => !todo.some((c) => c.id === o.id)) : [];
const out: Output[] = [];
for (const c of todo) {
  const id = await createRun(c.listing, c.vin, "check");
  for (let i = 0; i < 4 && (await getRun(id))!.status === "ready"; i++) { await drain(deps, { only: id }); if ((await getRun(id))!.status === "ready") await new Promise((r) => setTimeout(r, 7000)); }
  const steps = await getSteps(id), run = (await getRun(id))!;
  const failures = (await checkPath(id)).filter((k) => !k.ok).map((k) => k.name);
  const spent = steps.reduce((a, s) => a + Number(s.cost_usd), 0);
  out.push({ id: c.id, run: id, model: steps.find((s) => s.name === "decide")?.model ?? "none", verdict: steps.findLast((s) => s.name === "write_verdict")?.output ?? { stopped: run.status }, ledger: run.ledger, path_failures: failures, cost_usd: spent });
  console.log(`${c.id}  ${run.status}  $${spent.toFixed(4)}  ${failures.join("; ") || "path ok"}`);
}
writeFileSync("evals/outputs.json", JSON.stringify([...kept, ...out].sort((a, b) => a.id.localeCompare(b.id)), null, 1) + "\n");
console.log(`total $${out.reduce((a, o) => a + o.cost_usd, 0).toFixed(2)}`);
await db().end();
