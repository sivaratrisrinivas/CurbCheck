import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Item } from "./grader";

const load = (f: string): any[] => { const p = join(process.cwd(), "evals", `${f}.json`); return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : []; };
const cited = (f: { ids: number[] } | undefined, said: Record<string, string>) => ({ owners: f?.ids.length ?? null, complaints: (f?.ids ?? []).flatMap((id) => (said[id] ? [{ id, body: said[id] }] : [])) });
/** What a grader may see: the ad, the verdict and the complaints it cites, in a shuffled order that stays the same. Never a grade, a score or a note. */
export function itemsFrom(cases: string, runs: string): Item[] {
  const outputs = load(runs), said = load(`${cases}-complaints`) as unknown as Record<string, string>, spot = (id: string) => createHash("sha256").update(`b ${id}`).digest("hex");
  return load(cases).flatMap((c) => {
    const o = outputs.find((x) => x.id === c.id);
    if (!o?.verdict?.headline) return [];
    const { call, headline, risks, questions } = o.verdict;
    return [{ id: c.id, listing: c.listing, flags: [...o.ledger.red_flags, ...o.ledger.contradictions],
      verdict: { call, headline, questions, risks: risks.map((r: any) => ({ title: r.title, why: r.why, ...cited(o.ledger.findings[r.finding], said) })) } }];
  }).sort((a, b) => spot(a.id).localeCompare(spot(b.id)));
}
