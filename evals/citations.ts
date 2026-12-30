// Does a cited owner really report each fault a saved verdict names? Free: it reads files and the complaints table.
//   DATABASE_URL=... npm run evals:citations
// Claude read the complaints and filled in citations.json by hand. This checks that every quote is in its complaint, that the
// verdict does cite that complaint, and that no cited risk was skipped. Then it counts.
import { readFileSync } from "node:fs";
import { db, q } from "../lib/db.ts";
import type { Citation } from "../lib/saved.ts";

const read = (f: string) => JSON.parse(readFileSync(`evals/${f}.json`, "utf8"));
const runs = [...read("outputs"), ...read("form2-fresh-opus"), ...read("form3-ads-opus"), ...read("form4-ads-opus")] as any[];
const all = read("citations") as Citation[];
const bodies = new Map((await q<{ id: number; body: string }>("select id, body from complaints where id = any($1)", [all.flatMap((c) => c.complaint ?? [])])).map((c) => [c.id, c.body]));
const problems: string[] = [];
for (const c of all) {
  const run = runs.find((r) => r.id === c.run), ids: number[] = (c.finding === null ? null : run?.ledger.findings[c.finding])?.ids ?? [];
  if (!run?.verdict.risks.some((r: any) => r.finding === c.finding && r.title === c.risk)) problems.push(`${c.run}: no risk called "${c.risk}"`);
  if (c.complaint === null ? !c.note : !ids.includes(c.complaint) || !bodies.get(c.complaint)?.includes(c.quote!)) problems.push(`${c.run}: "${c.fault}" doesn't check out`);
}
const risks = runs.flatMap((r) => r.verdict.risks.filter((x: any) => x.finding !== null).map((x: any) => `${r.id} ${x.finding}`));
for (const k of risks) if (!all.some((c) => `${c.run} ${c.finding}` === k)) problems.push(`${k}: not checked`);
const of = (x: Citation[]) => new Set(x.map((c) => `${c.run} ${c.finding}`));
for (const [name, mine] of [["old matcher", all.filter((c) => !c.run.startsWith("last"))], ["matcher that needs the owner's words", all.filter((c) => c.run.startsWith("last"))]] as const) {
  const bad = mine.filter((c) => c.complaint === null), backed = of(mine.filter((c) => c.complaint !== null));
  console.log(`${name}: ${mine.length} faults pinned on owners, ${bad.length} in no complaint cited, in ${of(bad).size} risks and ${new Set(bad.map((c) => c.run)).size} runs. ${[...of(bad)].filter((k) => !backed.has(k)).length} risks have nothing behind them`);
}
console.log(problems.length ? problems.join("\n") : "every quote is in its complaint, and no risk was skipped");
await db().end();
process.exit(problems.length ? 1 : 0);
