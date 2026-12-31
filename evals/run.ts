// Run the agent on chosen cases with real models and save everything it did. Spends money.
//   npm run evals:run -- opus 0.50 attack-01 trap-01     stop once today's spending reaches $0.50; a group name like "attack" works too
//   add "last" as the group to run evals/last-ads.json, the ads kept back from development
//   npm run evals:run -- free 4000 attack     the free models on Cloudflare: here the cap is in neurons, and no Claude key is needed
//   "opus" lets Opus decide and write the verdict. "haiku" uses Haiku for everything and saves to its own file.
// A case that already has a saved answer is skipped, so nothing is ever paid for twice.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Output } from "../lib/judge.ts";
import { allowance, neurons } from "../lib/cloudflare.ts";
import { FREE } from "./free-pair.ts";
import { sideSpend } from "./spend.ts";

const [setup, capText, ...wanted] = process.argv.slice(2);
const cap = Number(capText);
if (!(cap > 0) || !wanted.length || !["opus", "haiku", "free"].includes(setup!)) throw new Error("usage: evals:run -- <opus|haiku|free> <cap in dollars, or neurons> <case or group> ...");
const free = setup === "free", unit = (n: number) => (free ? `${n.toFixed(0)} neurons` : `$${n.toFixed(4)}`);
process.env.READER_MODEL = free ? FREE.reader : "claude-haiku-5-5";
process.env.PLANNER_MODEL = free ? FREE.planner : setup === "haiku" ? "claude-haiku-5-5" : "claude-opus-5-6";
if (free) { delete process.env.ANTHROPIC_API_KEY; allowance.limit = cap; }
// The engine sets a call's worst price aside before making it, so this is a hard stop, not a check afterwards.
process.env.MAX_DAY_USD = process.env.MAX_RUN_USD = String(free ? Infinity : cap);
// Judging and trial reads are paid outside the database, so take them off what the database may still spend.
if (process.env.MAX_TOTAL_USD && !free) process.env.MAX_TOTAL_USD = String(Number(process.env.MAX_TOTAL_USD) - sideSpend());
const { db, q } = await import("../lib/db.ts");
const { createRun, drain, getRun, getSteps, realDeps } = await import("../lib/engine.ts");
const { claude } = await import("../lib/models.ts");
const { checkPath } = await import("../lib/path-checks.ts");

const fresh = wanted.some((w) => w.startsWith("last"));
// Answers from before a change of form are kept as they were, so each form gets its own files. The fourth is the third form with the stricter matcher.
const file = free ? `evals/free-${fresh ? "ads" : "attacks"}.json` : `evals/form4-${fresh ? "ads" : "attacks"}-${setup}.json`;
const saved: Output[] = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
const cases = (JSON.parse(readFileSync(fresh ? "evals/last-ads.json" : "evals/cases.json", "utf8")) as { id: string; group: string; listing: string; vin: string | null }[])
  .filter((c) => (wanted.includes(c.id) || wanted.includes(c.group)) && !saved.some((o) => o.id === c.id));
const [{ n: rows }] = await q("select count(*) n from complaints") as [{ n: number }];
console.log(`${cases.length} to run, ${rows.toLocaleString("en-US")} complaints loaded`);
const deps = realDeps(claude());
for (const c of cases) {
  // A full check takes about 1,000 neurons. Don't start one that can't finish.
  if (free && allowance.limit - allowance.used < 1100) { console.log(`stopped before ${c.id}: the rest of today's allowance is too small for a whole check`); break; }
  const id = await createRun(c.listing, c.vin, "check");
  for (let i = 0; i < 4 && (await getRun(id))!.status === "ready"; i++) {
    await drain(deps, { only: id });
    if ((await getRun(id))!.status === "ready") await new Promise((r) => setTimeout(r, 10_000));
  }
  const steps = await getSteps(id), run = (await getRun(id))!;
  const failures = (await checkPath(id)).filter((k) => !k.ok).map((k) => k.name);
  const spent = steps.reduce((a, s) => a + (free ? (s.model ? neurons(s.model, s.tokens_in, s.tokens_out) : 0) : s.cost_usd), 0);
  const verdict = steps.findLast((s) => s.name === "write_verdict" && s.status === "done")?.output;
  console.log(`${c.id} ${run.status} ${unit(spent)} ${failures.join("; ") || "path ok"}${verdict ? "" : ` STOPPED: ${steps.at(-1)!.output?.error}`}`);
  if (!verdict) { if (/cap|budget/.test(steps.at(-1)!.output?.error ?? "")) break; continue; }
  saved.push({ id: c.id, run: id, model: steps.find((s) => s.name === "decide")!.model!, complaints_loaded: rows, verdict, ledger: run.ledger, path_failures: failures, cost_usd: free ? 0 : spent, ...(free ? { neurons: Math.round(spent) } : {}),
    trace: steps.map(({ run_id: _, input, ...s }) => ({ ...s, input: s.name === "read_listing" ? null : input })) });
  writeFileSync(file, JSON.stringify(saved.sort((a, b) => a.id.localeCompare(b.id)), null, 1) + "\n");
}
const [t] = await q("select coalesce(sum(cost_usd), 0) as usd from steps");
console.log(free ? `${allowance.used.toFixed(0)} neurons used in this run` : `spent so far, everything ever: $${(t.usd + sideSpend()).toFixed(4)}`);
await db().end();
