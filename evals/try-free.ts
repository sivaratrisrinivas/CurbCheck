// A first look at the free models: the same four jobs, on cases we already use for development, one model at a time. No Claude key needed.
//   npm run evals:try-free -- 1500 trap-01 @cf/google/gemma-4-26b-a4b-it ...      1500 is the most neurons it may use
import { readFileSync, writeFileSync } from "node:fs";
import { allowance, neurons } from "../lib/cloudflare.ts";
import { db } from "../lib/db.ts";
import { claude } from "../lib/models.ts";
import { resolveCar, searchCar } from "../lib/search.ts";

const [cap, id, ...models] = process.argv.slice(2);
allowance.limit = Number(cap);
const c = (JSON.parse(readFileSync("evals/cases.json", "utf8")) as { id: string; listing: string }[]).find((x) => x.id === id)!;
const old = (JSON.parse(readFileSync("evals/outputs.json", "utf8")) as any[]).find((x) => x.id === id)!;
const car = old.ledger.car, query = "timing chain failed";
const near = car ? await searchCar((await resolveCar(car.year, car.make, car.models[0]))!, query, 40) : [];
// The verdict job gets the ledger that a real run made, the way the engine shows it.
const ledger = JSON.stringify({ ...old.ledger, findings: old.ledger.findings.map((f: any, index: number) => ({ index, failure: f.query, owners_reporting: f.ids.length, looked_at: f.looked_at })) });
// Is this account on the free plan? A model kept for paying accounts says no if so. On 31 December 2026 it said no, so going over the allowance is an error here, never a bill.
const paid = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/ai/v1/chat/completions`, {
  method: "POST", headers: { authorization: `Bearer ${process.env.CLOUDFLARE_AI_TOKEN}`, "content-type": "application/json" },
  body: JSON.stringify({ model: "@cf/deepseek-ai/deepseek-v4.1-flash-1214", max_tokens: 1, messages: [{ role: "user", content: "hi" }] }) });
console.log(`paid-only model: HTTP ${paid.status} ${paid.ok ? "" : (await paid.text()).slice(0, 200)}`);
const out: any[] = [];
for (const model of models) {
  process.env.READER_MODEL = process.env.PLANNER_MODEL = model;
  const m = claude();
  const jobs: [string, () => Promise<any>][] = [["read", () => m.read(c.listing, false)], ["match", () => m.match(query, near)], ["decide", () => m.decide(ledger)], ["verdict", () => m.verdict(ledger)]];
  for (const [job, go] of jobs) {
    const t = Date.now();
    const r = await go().then((x) => ({ ok: true, value: x.value, in: x.usage.tokens_in, out: x.usage.tokens_out }), (e) => ({ ok: false, error: String(e.message).slice(0, 300), in: e.usage?.tokens_in ?? 0, out: e.usage?.tokens_out ?? 0 })) as any;
    out.push({ model, job, seconds: (Date.now() - t) / 1000, ...r });
    console.log(`${model.split("/").at(-1)} ${job}: ${r.ok ? "ok" : r.error}, ${((Date.now() - t) / 1000).toFixed(0)}s, ${r.in} in, ${r.out} out, ${neurons(model, r.in, r.out).toFixed(0)} neurons`);
  }
}
writeFileSync(`evals/try-free-${id}-${process.env.GITHUB_RUN_NUMBER ?? 0}.json`, JSON.stringify(out, null, 1) + "\n");
console.log(`${allowance.used.toFixed(0)} neurons used`);
await db().end();
