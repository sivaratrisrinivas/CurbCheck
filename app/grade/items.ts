import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Item } from "./grader";

const load = (f: string): any[] => { const p = join(process.cwd(), "evals", `${f}.json`); return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : []; };
/** What a grader may see: the ad and the verdict, in a shuffled order that stays the same. Never a grade, a score or a note. */
export function itemsFrom(cases: string, runs: string): Item[] {
  const outputs = load(runs), spot = (id: string) => createHash("sha256").update(`b ${id}`).digest("hex");
  return load(cases).flatMap((c) => {
    const o = outputs.find((x) => x.id === c.id);
    if (!o?.verdict?.headline) return [];
    const { call, headline, risks, questions } = o.verdict;
    return [{ id: c.id, listing: c.listing, flags: [...o.ledger.red_flags, ...o.ledger.contradictions],
      verdict: { call, headline, questions, risks: risks.map((r: any) => ({ title: r.title, why: r.why, owners: r.finding === null ? null : o.ledger.findings[r.finding]?.ids.length ?? null })) } }];
  }).sort((a, b) => spot(a.id).localeCompare(spot(b.id)));
}
