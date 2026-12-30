// How often each fault's words turn up in complaints about any car: a random 1 in 12. Run it after changing lib/faults.ts.
import { writeFileSync } from "node:fs";
import { db, q } from "../lib/db.ts";
import { tally } from "../lib/faults.ts";

const bodies = (await q<{ body: string }>("select body from complaints where id % 12 = 5")).map((r) => r.body);
writeFileSync(new URL("../lib/fault-rates.json", import.meta.url), JSON.stringify(Object.fromEntries(tally(bodies).map((t) => [t.name, +(t.n / bodies.length).toFixed(5)])), null, 1) + "\n");
console.log(`${bodies.length} complaints`);
await db().end();
