import { q } from "./db.ts";
import { embedQuery } from "./embed.ts";
import { FAULTS, reportedMost, saysIt } from "./faults.ts";
import { FIRST_SEARCHES, IDS_PER_SEARCH } from "./ledger.ts";

export type Car = { year: number; make: string; models: string[] };
export type Complaint = { id: number; component: string; miles: number | null; received: string; crash: boolean; fire: boolean; body: string };
const COLS = "id, component, miles, received::text, crash, fire, body";
const FILTER = "make = $1 and model = any($2) and year = $3";

/** Turn loose words ("f150", "328i xDrive") into the exact names NHTSA files under. Unknown names become null. */
export async function resolveCar(year: number | null, make: string | null, model: string | null): Promise<Car | null> {
  if (!year || !make || !model) return null;
  model = model.replace(/^\s*[1-8z][\s-]*series\s+(?=[a-z]?\d)/i, ""); // "3 Series 328i" is filed as 328I
  const rows = await q<{ make: string; model: string; exact: boolean }>(
    `with want as (select upper(regexp_replace($2, '[^A-Za-z0-9]', '', 'g')) k, upper(regexp_replace($1, '[^A-Za-z0-9]', '', 'g')) mk),
     have as (select distinct c.make, c.model, regexp_replace(c.model, '[^A-Z0-9]', '', 'g') k from complaints c, want
              where c.make in (select make from (select distinct make from complaints where year = $3) m
                               where regexp_replace(make, '[^A-Z0-9]', '', 'g') = (select case mk when 'CHEVY' then 'CHEVROLET' when 'VW' then 'VOLKSWAGEN' else mk end from want))
                and c.year = $3)
     select have.make, have.model, have.k = want.k as exact from have, want
     where length(have.k) > 1 and length(want.k) > 1 and (have.k = want.k or have.k like want.k || '%' or want.k like have.k || '%')`,
    [make, model, year]);
  if (!rows.length) return model.length > 4 ? nearest(year, make, model) : null;
  const exact = rows.filter((r) => r.exact);
  const use = exact.length ? exact : rows;
  return { year, make: use[0]!.make, models: use.map((r) => r.model).sort() };
}

/** "Calaber" is a Caliber. One name of the same make and year, two letters off at most, and only if no other is as close. */
async function nearest(year: number, make: string, model: string): Promise<Car | null> {
  const key = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const rows = await q<{ make: string; model: string }>("select distinct make, model from complaints where year = $1 and make = $2", [year, make.toUpperCase()]);
  const scored = rows.map((r) => ({ ...r, off: letters(key(r.model), key(model)) })).filter((r) => r.off <= 2 && r.off < key(model).length / 3 && !/\d/.test(r.model)).sort((a, b) => a.off - b.off);
  return scored[0] && scored[0].off !== scored[1]?.off ? { year, make: scored[0].make, models: [scored[0].model] } : null;
}
/** How many letters to add, drop or change to turn one word into the other. */
function letters(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) row = row.reduce<number[]>((next, up, j) => [...next, j ? Math.min(next[j - 1]! + 1, up + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)) : i], []);
  return row[b.length]!;
}

export async function overview(car: Car) {
  const args = [car.make, car.models, car.year];
  const [t] = await q<{ n: number }>(`select count(*) n from complaints where ${FILTER}`, args);
  const top = await q<{ part: string; n: number }>(
    `select split_part(p, ':', 1) part, count(distinct id) n from complaints, unnest(string_to_array(component, ' | ')) p
     where ${FILTER} and p <> '' group by 1 order by 2 desc, 1 limit 8`, args);
  const bodies = await q<{ body: string }>(`select body from complaints where ${FILTER}`, args);
  return { total: t!.n, components: top.map((r) => [r.part, r.n] as [string, number]), often: reportedMost(bodies.map((b) => b.body), FIRST_SEARCHES) };
}

/**
 * One car never has more than a few thousand complaints, so the B-tree finds them and we compare every one
 * exactly. That is both faster and more accurate than the vector index here; see "Search" in the README.
 * For a fault that code counted itself, the complaints it counted come first: their owners put it in words nearness can miss.
 */
export async function searchCar(car: Car, text: string, limit = IDS_PER_SEARCH): Promise<Complaint[]> {
  const args = [car.make, car.models, car.year];
  const said = text in FAULTS ? (await q<Complaint>(`select id, body from complaints where ${FILTER}`, args)).filter((c) => saysIt(text, c.body)).map((c) => c.id) : [];
  return q<Complaint>(`select ${COLS} from complaints where ${FILTER} and vec is not null order by id = any($6::int[]) desc, vec <=> $4::halfvec limit $5`,
    [...args, await embedQuery(text), limit, said]);
}

/** Across every car: binary HNSW picks 100 candidates by Hamming distance, then exact cosine picks the best. */
export const TWO_STAGE = `
  with near as materialized (select id, vec from complaints order by bits <~> binary_quantize($1::halfvec)::bit(256) limit $2)
  select id from near order by vec <=> $1::halfvec limit $3`;
export const EXACT = `select id from complaints order by vec <=> $1::halfvec limit $2`;
