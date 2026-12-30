// Scripted stand-ins for the models and the outside lookups, so tests need no keys and no network.
// Everything here is a FIXTURE: it proves the harness, and says nothing about how well a model reads.
import { readFileSync } from "node:fs";
import { db, q } from "../lib/db.ts";
import type { Deps } from "../lib/engine.ts";
import type { Facts } from "../lib/facts.ts";
import type { Models } from "../lib/models.ts";

export const COMPLAINTS = JSON.parse(readFileSync(new URL("./fixtures/complaints.json", import.meta.url), "utf8")) as any[];
export const CAR = { year: 2013, make: "BMW", models: ["328I"] };
export const VIN = "WBA3A5C50DF123456";
export const LISTING = `2013 BMW 328i, 92k miles, $8,900. One owner, clean title, runs great. VIN ${VIN}`;
export const facts = (over: Partial<Facts> = {}): Facts => ({
  year: 2013, make: "BMW", model: "328i", price_usd: 8900, miles: 92000, owners: 1, vin: VIN, vin_refused: false, vin_offered: false,
  fuel: null, engine_litres: null, titles: ["clean"], title_cause: null, seller: null, other_cars_for_sale: false, parts: [], no_box: [],
  claims: [], pressure: [], symptoms: [], instructions: [], ...over,
});

const usage = { model: "fixture", tokens_in: 100, tokens_out: 20, cost_usd: 0.0001 };
/** What a perfect matcher would copy out: the match itself and the few words around it. */
export const found = (cs: { id: number; body: string }[], what: RegExp) => cs.flatMap((c) => { const m = new RegExp(`(\\S+\\s+){0,4}\\S*(${what.source})\\S*(\\s+\\S+){0,4}`, "i").exec(c.body); return m ? [{ id: c.id, words: m[0] }] : []; });
export function fixtureModels(over: Partial<Models> = {}): Models {
  return {
    worst: () => 0.01,
    read: async (text, isReply) => ({ usage, value: isReply
      ? facts({ vin: null, miles: null, price_usd: null, claims: /not the first owner|third owner/i.test(text) ? ["service_records"] : [], owners: /third owner/i.test(text) ? 3 : null })
      : facts() }),
    match: async (_q, cs) => ({ usage, value: { matches: found(cs, /timing/i) } }),
    decide: async (ledger) => ({ usage, value: JSON.parse(ledger).findings.length
      ? { why: "I know enough.", actions: [{ tool: "write_verdict", query: null }] }
      : { why: "This engine is known for one thing.", actions: [{ tool: "search_complaints", query: "timing chain failure" }] } }),
    answer: async (_l, cs) => ({ usage, value: { pairs: cs.slice(0, 1).map((c) => ({ seller: "runs great", id: c.id, owner: c.body.trim().slice(0, 30) })), claim: null } }),
    verdict: async () => ({ usage, value: { call: "only_if", headline: "Only if the timing chain is done.", risks: [{ title: "Timing chain", why: "It can wreck the engine.", finding: 0 }], questions: ["Was the timing chain replaced?", "Can you send service records?", "May my mechanic inspect it?"] } }),
    ...over,
  };
}
export const fixtureDeps = (over: Partial<Deps> = {}, models: Partial<Models> = {}): Deps => ({
  models: fixtureModels(models),
  decodeVin: async () => ({ ok: true, year: 2013, make: "BMW", model: "328i", engine: "2.0L 4-cylinder", note: null }),
  getRecalls: async () => [], resolveCar: async (y, mk, m) => (y && mk && m ? CAR : null),
  overview: async () => ({ total: 175, components: [["ENGINE", 112]], often: [] }),
  searchCar: async () => COMPLAINTS.slice(0, 40), ...over,
});

/** A clean database per test file run. Refuses to touch anything not named for tests. */
export async function resetDb() {
  const url = process.env.DATABASE_URL ?? "";
  if (!/_test(\?|$)/.test(url)) throw new Error("Tests wipe their database. Point DATABASE_URL at one whose name ends in _test.");
  await q("drop table if exists runs, steps, outbox, complaints, labels cascade");
  await q(readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8"));
  const cols = "id, make, model, year, component, miles, received, crash, fire, body";
  await q(`insert into complaints (${cols}) select ${cols} from json_populate_recordset(null::complaints, $1)`, [JSON.stringify(COMPLAINTS)]);
}
export const closeDb = () => db().end();
/** Pretend the dead worker's two-minute lease ran out. */
export const passTime = (id: string) => q("update runs set lease_until = clock_timestamp() - interval '1 second' where id = $1 and lease_until is not null", [id]);
