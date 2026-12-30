// Does it search for what owners of a car report most? Free: no model is called.
// common-faults.json holds what Claude found by reading: faults the last test missed on cars we know, and the common ones on 15 other cars,
// read from up to 26 complaints each and saved before the counter first ran on them. "planner" says what the planner asked for in the saved run.
// With --near it also checks that the 40 complaints a search brings back hold the owners who said it. That needs the real vectors.
import { readFileSync } from "node:fs";
import { db, q } from "../lib/db.ts";
import { reportedMost, saysIt } from "../lib/faults.ts";
import { FIRST_SEARCHES } from "../lib/ledger.ts";
import { searchCar, type Car } from "../lib/search.ts";

type Fault = { fault: string; ours: string[]; planner: string | null };
const sets = JSON.parse(readFileSync(new URL("./common-faults.json", import.meta.url), "utf8")) as Record<string, Record<string, { car: Car; faults: Fault[] }>>;
const near = process.argv.includes("--near");
for (const [set, cars] of Object.entries(sets)) {
  let all = 0, before = 0, after = 0, said = 0, shown = 0;
  for (const [id, { car, faults }] of Object.entries(cars)) {
    const rows = await q<{ id: number; body: string }>(`select id, body from complaints where make = $1 and model = any($2) and year = $3${near ? " and vec is not null" : ""}`, [car.make, car.models, car.year]);
    const top = reportedMost(rows.map((r) => r.body), FIRST_SEARCHES);
    const missed = faults.filter((f) => !f.planner && !f.ours.some((x) => top.includes(x)));
    all += faults.length; before += faults.filter((f) => f.planner).length; after += faults.length - missed.length;
    console.log(`${id} ${car.year} ${car.make} ${car.models[0]}: searches ${top.join(", ") || "nothing"}${missed.length ? `. Still missed: ${missed.map((f) => f.fault).join(", ")}` : ""}`);
    if (near) for (const name of top) {
      const owners = rows.filter((r) => saysIt(name, r.body)).length, got = (await searchCar(car, name)).filter((c) => saysIt(name, c.body)).length;
      said += Math.min(owners, 40); shown += got;
      if (got < Math.min(owners, 40) / 2) console.log(`    weak: "${name}" brings back ${got} of ${owners}`);
    }
  }
  console.log(`== ${set}: ${before} of ${all} common faults searched before, ${after} now${near ? `. Searches bring back ${shown} of the ${said} complaints they could` : ""}\n`);
}
await db().end();
