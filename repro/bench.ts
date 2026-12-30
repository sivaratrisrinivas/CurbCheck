// How fast is search, and how much does the binary index miss? Compares against an exact scan of every row.
//   npm run bench                  50 text queries through the real embedding provider
//   npm run bench -- --standin     50 stored vectors as queries; tests the harness only
import { readFileSync } from "node:fs";
import { db, q } from "../lib/db.ts";
import { embedQuery } from "../lib/embed.ts";
import { EXACT, TWO_STAGE } from "../lib/search.ts";

const standin = process.argv.includes("--standin");
const K = 10;
const texts = readFileSync(new URL("../evals/queries.txt", import.meta.url), "utf8").trim().split("\n");
const vecs: string[] = standin
  ? (await q("select vec::text v from complaints where id % 9973 = 7 order by id limit 50")).map((r) => r.v)
  : await Promise.all(texts.map(embedQuery));
const [{ n }] = await q("select count(vec) n from complaints") as [{ n: number }];
const cars = await q(`select make, model, year, count(*) n from complaints group by 1,2,3 order by 4 desc limit 50`);

const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.ceil(xs.length * p) - 1]!.toFixed(1);
const c = await db().connect();
async function timed(sql: string, args: unknown[]) {
  const t = performance.now();
  const { rows } = await c.query(sql, args);
  return { ms: performance.now() - t, ids: rows.map((r) => r.id as number) };
}
await c.query("set max_parallel_workers_per_gather = 0");
const truth: number[][] = [];
const exactMs: number[] = [];
for (const v of vecs) { const r = await timed(EXACT, [v, K]); truth.push(r.ids); exactMs.push(r.ms); }

console.log(`${standin ? "STAND-IN VECTORS: plumbing test only, not a result\n" : ""}${n.toLocaleString("en-US")} complaints, ${vecs.length} queries, top ${K}, one connection\n`);
const trip: number[] = []; for (let i = 0; i < 20; i++) trip.push((await timed("select 1 id", [])).ms);
console.log(`An empty query takes ${pct(trip, .5)} ms there and back. That is inside every time below.\n`);
console.log("method                                 p50 ms   p95 ms   recall@10");
const row = (name: string, ms: number[], recall: string) => console.log(`${name.padEnd(38)} ${pct(ms, .5).padStart(6)}   ${pct(ms, .95).padStart(6)}   ${recall}`);
row("exact scan, every car", exactMs, "1.000 (the reference)");
for (const near of [100, 400]) {
  await c.query(`set hnsw.ef_search = ${near}`);
  for (const v of vecs) await timed(TWO_STAGE, [v, near, K]); // warm the cache
  const ms: number[] = []; let hit = 0;
  for (const [i, v] of vecs.entries()) {
    const r = await timed(TWO_STAGE, [v, near, K]); ms.push(r.ms);
    hit += r.ids.filter((id) => truth[i]!.includes(id)).length;
  }
  row(`binary HNSW top ${near}, rescored, every car`, ms, (hit / (vecs.length * K)).toFixed(3));
}
const ms: number[] = [];
const one = "select id from complaints where make = $2 and model = $3 and year = $4 order by vec <=> $1::halfvec limit 40";
for (const pass of [0, 1]) for (const [i, v] of vecs.entries()) {
  const car = cars[i % cars.length]!;
  const r = await timed(one, [v, car.make, car.model, car.year]); if (pass) ms.push(r.ms);
}
row(`exact, one car (50 most-reported cars)`, ms, "1.000 (it is exact)");
c.release(); await db().end();
