// What a public replay may show. Built field by field, so a new column can't leak by accident.
import { q } from "./db.ts";
import { getRun, getSteps } from "./engine.ts";
import { mint } from "./approval.ts";
import { savedRun } from "./saved.ts";
import { checkPath } from "./path-checks.ts";

export async function viewRun(id: string, owner: boolean): Promise<View | null> {
  const saved = savedRun(id);
  if (saved) return saved;
  if (!process.env.DATABASE_URL) return null;
  const run = await getRun(id);
  if (!run) return null;
  const steps = await getSteps(id);
  const outbox = await q<{ idempotency_key: string; action: string; payload: any; created_at: string }>("select idempotency_key, action, payload, created_at from outbox where run_id = $1 order by created_at", [id]);
  const last = steps.at(-1)!;
  return JSON.parse(JSON.stringify({
    id, kind: run.kind, status: run.status, ledger: run.ledger, owner, steps, outbox,
    checks: run.status === "ready" ? [] : await checkPath(id),
    token: owner && last.status === "locked" ? mint(id, last.seq, last.input) : null,
    opening: steps.find((s) => s.name === "find_answer" && s.status === "done")?.output ?? null,
    scripted: steps.some((s) => s.model === "fixture"),
  })) as View;
}
export type View = {
  opening: import("./opening.ts").Opening | null;
  id: string; kind: string; status: string; owner: boolean; token: string | null; scripted: boolean;
  saved?: { on: string; made_up: boolean; by_hand: boolean; complaints: number; usd: number; corrections: { risk: string; fault: string; note: string }[]; misquotes: { where: string; note: string }[] };
  ledger: import("./ledger.ts").Ledger; steps: import("./engine.ts").Step[];
  outbox: { idempotency_key: string; action: string; payload: any; created_at: string }[]; checks: import("./path-checks.ts").Check[];
};
