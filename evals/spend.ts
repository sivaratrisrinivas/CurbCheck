// Money spent on models outside a run: the judge and trial reads. Runs keep their own bill in the database.
import { existsSync, readFileSync } from "node:fs";
export const sideSpend = (...files: string[]) => (files.length ? files : ["judged", "reads", "matches"]).reduce((sum, f) =>
  sum + (existsSync(`evals/${f}.json`) ? (JSON.parse(readFileSync(`evals/${f}.json`, "utf8")) as { cost_usd: number }[]).reduce((a, x) => a + x.cost_usd, 0) : 0), 0);
