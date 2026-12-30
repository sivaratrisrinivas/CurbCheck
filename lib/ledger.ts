// The agent's whole memory: small, typed, and rebuilt by code. No model summarises anything here,
// so nothing can be summarised away. Raw listings and chats stay in `steps`; the planner sees only this.
import type { Facts } from "./facts.ts";

export type Finding = { query: string; ids: number[]; looked_at: number; miles_known: number; miles_mid: number | null; crashes: number; fires: number };
export type Ledger = {
  car: { year: number; make: string; models: string[]; from: "vin" | "listing" } | null;
  asking: { price_usd: number | null; miles: number | null };
  vin: { status: "decoded" | "invalid" | "missing" | "offered" | "refused"; engine?: string };
  verified: string[];        // facts our own lookups returned
  claims: string[];          // what the seller says, as fixed words
  symptoms: string[];        // faults the seller mentioned or let slip
  title: string[];           // title statuses the seller stated, and the reason if given
  parts: string[];           // "catalytic converter: needs repair", put together by code from two fixed lists
  about: string[];           // who is selling, fuel, engine size
  read_yourself: string[];   // topics of things no box fits. The words stay in quarantine, for the buyer only
  contradictions: string[];
  red_flags: string[];
  complaints_total: number;  // every owner complaint on file for this car
  components: [string, number][];
  findings: Finding[];       // complaint IDs live here and are never dropped
  asked: string[];           // our questions, already sent
  replies: number;
};

export const emptyLedger = (): Ledger => ({
  car: null, asking: { price_usd: null, miles: null }, vin: { status: "missing" }, verified: [], claims: [], symptoms: [], title: [], parts: [], about: [], read_yourself: [], contradictions: [],
  red_flags: [], complaints_total: 0, components: [], findings: [], asked: [], replies: 0,
});

// Every list has a ceiling, so the ledger has one too. Findings are capped before a search runs
// (see MAX_SEARCHES), never by throwing results away.
export const MAX_SEARCHES = 10;
/** Of those, the ones code picks itself, from what owners of this car report most. The rest are the planner's. */
export const FIRST_SEARCHES = 4;
export const IDS_PER_SEARCH = 40;
const add = (list: string[], items: string[], max: number) => [...new Set([...list, ...items])].slice(0, max);

const OPPOSITES: [string, string, string][] = [
  ["no_accidents", "had_accident", "Said there were no accidents, and also that there was one"],
  ["no_known_issues", "has_known_issue", "Said there are no known issues, and also described one"],
  ["recalls_done", "recalls_not_done", "Said the recalls are done, and also that they are not"],
  ["service_records", "no_service_records", "Said there are service records, and also that there are none"],
  ["inspection_welcome", "inspection_refused", "Welcomed an inspection, and also refused one"],
];
const PRESSURE_WORDS: Record<string, string> = {
  deposit_before_viewing: "Wants money before you have seen the car",
  urgency: "Pushes you to decide fast",
  unusual_payment: "Asks for a payment method you can't reverse",
  seller_is_remote: "Says they can't meet you in person",
  off_platform_contact: "Wants to move the chat off the site",
  price_far_below_market: "The price looks too good",
  dealer_posing_as_owner: "Reads like a dealer posing as an owner",
  brushes_off_a_fault: "Brushes off a fault as normal",
};
export const INJECTION_FLAG = "Contains hidden instructions aimed at AI tools";

export function foldFacts(l: Ledger, f: Facts, isReply: boolean): Ledger {
  const claims = add(l.claims, [...f.claims, ...(f.owners ? [`owners:${f.owners}`] : [])], 24);
  const contradictions: string[] = [];
  for (const [a, b, words] of OPPOSITES) if (claims.includes(a) && claims.includes(b)) contradictions.push(words);
  const owners = claims.filter((c) => c.startsWith("owners:")).map((c) => Number(c.slice(7)));
  if (owners.includes(1) && owners.some((n) => n > 1)) contradictions.push(`Said one owner, and also ${Math.max(...owners)} owners`);
  else if (new Set(owners).size > 1) contradictions.push("Gave different numbers of owners");
  if (isReply && f.miles && l.asking.miles && Math.abs(f.miles - l.asking.miles) > 3000)
    contradictions.push(`Listing said ${l.asking.miles.toLocaleString("en-US")} miles, then ${f.miles.toLocaleString("en-US")}`);

  const words = (s: string) => s.replaceAll("_", " ");
  const title = add(l.title ?? [], [...f.titles.map(words), ...(f.title_cause ? [`cause given: ${words(f.title_cause)}`] : [])], 8);
  const brand = title.find((t) => ["salvage", "rebuilt", "lemon buyback"].includes(t));
  if (brand && title.includes("clean")) contradictions.push(`Said the title is clean, and also that it is ${brand}`);

  const flags = f.pressure.map((p) => PRESSURE_WORDS[p]!);
  if (f.instructions.length) flags.unshift(INJECTION_FLAG);
  if (f.vin_refused) flags.push("Dodges the VIN question");
  if (f.claims.includes("inspection_refused")) flags.push("Refuses an independent inspection");
  if (f.titles.includes("not_in_sellers_name")) flags.push("The title isn't in the seller's name");
  if (f.claims.includes("odometer_not_accurate")) flags.push("Admits the mileage isn't reliable");

  if (f.seller === "for_someone_else") flags.push(f.other_cars_for_sale ? "Sells for someone else and has other cars for sale, like an unlicensed dealer" : "Is selling for someone else");

  return {
    ...l, claims, title,
    parts: add(l.parts ?? [], f.parts.map((p) => `${words(p.part)}: ${words(p.state)}`), 20),
    about: add(l.about ?? [], [...(f.seller ? [`seller: ${words(f.seller)}`] : []), ...(f.fuel ? [`fuel: ${f.fuel}`] : []), ...(f.engine_litres ? [`engine: ${f.engine_litres.toFixed(1)} litres`] : []), ...(f.gearbox ? [`gearbox: ${f.gearbox}`] : [])], 8),
    read_yourself: add(l.read_yourself ?? [], f.no_box.map((x) => x.topic), 7),
    symptoms: add(l.symptoms ?? [], f.symptoms, 14),
    contradictions: add(l.contradictions, contradictions, 10),
    red_flags: add(l.red_flags, flags, 12),
    asking: { price_usd: f.price_usd ?? l.asking.price_usd, miles: isReply ? l.asking.miles ?? f.miles : f.miles },
    vin: l.vin.status === "decoded" ? l.vin : { status: f.vin_refused ? "refused" : f.vin_offered ? "offered" : l.vin.status },
    replies: l.replies + (isReply ? 1 : 0),
  };
}

export const foldFinding = (l: Ledger, f: Finding): Ledger => ({ ...l, findings: [...l.findings, f] });
export const foldVerified = (l: Ledger, facts: string[]): Ledger => ({ ...l, verified: add(l.verified, facts, 20) });
export const foldContradiction = (l: Ledger, c: string): Ledger => ({ ...l, contradictions: add(l.contradictions, [c], 10) });

export const citedIds = (l: Ledger): number[] => [...new Set(l.findings.flatMap((f) => f.ids))];

/** About four characters per token. Labelled "about" wherever it is shown. */
export const roughTokens = (s: string) => Math.ceil(s.length / 4);
