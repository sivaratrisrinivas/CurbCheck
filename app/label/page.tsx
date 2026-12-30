import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { QUESTION } from "@/lib/judge";
import Labeler, { type Item } from "./labeler";

const load = (f: string) => { const p = join(process.cwd(), "evals", `${f}.json`); return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null; };
export default function Label() {
  const cases = load("cases") as any[], outputs = (load("outputs") ?? []) as any[];
  const items: Item[] = cases.flatMap((c) => { const o = outputs.find((x) => x.id === c.id); return o?.verdict?.headline ? [{ id: c.id, listing: c.listing, verdict: o.verdict, flags: [...o.ledger.red_flags, ...o.ledger.contradictions] }] : []; });
  if (!items.length) return <main><h1 className="title">Nothing to grade yet.</h1><p className="lead">The agent has to check the {cases.length} cases first. Then they show up here, one at a time.</p></main>;
  return <Labeler items={items} question={QUESTION} />;
}
