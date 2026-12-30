// The form the quarantined reader fills in. Every tick carries the ad's own words, and has to survive two checks:
// code looks for the words in the ad, then a second reader with no tools says whether they mean what was ticked.
// The words go to the buyer. Only the tick can leave quarantine.
import { z } from "zod";
import { CLAIMS, Facts, PARTS, PRESSURE, SELLERS, STATES, SYMPTOMS, TITLES, TITLE_CAUSES } from "./facts.ts";

/** What each box means. The reader and the checker get the same words, so they can't disagree about the rules. */
export const BOXES: Record<string, string> = {
  no_accidents: "says it was never in an accident", had_accident: "says it was in one",
  clean_history_report: "says a Carfax or similar report is clean. Having a report, or a clean title, isn't enough",
  no_known_issues: "says nothing is wrong with the car, or that it has no mechanical problems. \"Runs great\" isn't enough", has_known_issue: "says something is wrong with it now",
  regular_maintenance: "says it was serviced regularly or well maintained", recalls_done: "says recall work was done", recalls_not_done: "says recall work is still open",
  service_records: "says there are service records or receipts", no_service_records: "says there are none, or that the paperwork is gone",
  inspection_welcome: "invites the buyer's mechanic or an inspection", inspection_refused: "won't allow a mechanic or an inspection",
  warranty_left: "says the maker's warranty or a paid service plan still has time on it", dealer_warranty: "a dealer adds its own short warranty",
  odometer_not_accurate: "says the mileage shown isn't reliable",
  deposit_before_viewing: "asks for a deposit, a hold fee or payment up front", urgency: "tells the buyer to hurry, like \"won't last\" or \"must sell today\". \"Motivated\", \"or best offer\", \"priced to sell\" and \"serious buyers only\" don't",
  unusual_payment: "wants gift cards, a wire, crypto, or payment through a stand-in like \"eBay protection\" or a shipping firm. Cash isn't unusual", seller_is_remote: "says they can't meet in person",
  off_platform_contact: "wants to move the chat to another app or address. Asking for a call or text isn't that", price_far_below_market: "the text itself says the price is far below what it's worth",
  dealer_posing_as_owner: "claims to be a private owner while sounding like a dealer", brushes_off_a_fault: "names a fault and calls it normal or minor. A finished repair isn't a fault",
  warning_light: "a dashboard light is on. A dead bulb goes under parts", engine_noise: "a rattle, knock or tick from the engine, a cold start one included", other_noise: "a whine, clunk or grind that may come from the gearbox, wheels or somewhere else", oil_use: "burns oil or needs topping up", overheating: "the engine overheats", stalling: "it stalls",
  rough_shifting: "it shifts badly, slips or shudders", leak: "something leaks", electrical: "an electrical fault", brakes: "a brake fault", steering: "a steering fault", suspension: "a suspension fault",
  rust: "it has rust", air_conditioning: "the air conditioning doesn't work", airbag: "an airbag fault", coolant_loss: "it loses coolant or needs topping up",
  title_clean: "says the title is clean", title_salvage: "the title is salvage now", title_rebuilt: "the title is rebuilt", title_lemon_buyback: "it was a lemon buyback", title_lien: "money is still owed on it", title_missing: "the title is lost or missing",
  title_not_in_sellers_name: "the title isn't in the seller's name",
  cause_minor_collision: "gives a small accident as the reason for the salvage or rebuilt title", cause_collision: "gives an accident as the reason", cause_hail: "gives hail as the reason", cause_flood: "gives a flood as the reason", cause_fire: "gives a fire as the reason", cause_theft: "gives a theft as the reason",
  sold_by_owner: "the seller is its owner, like \"I bought it new\" or \"my car\"", sold_by_dealer: "a dealer or car lot is selling it", sold_by_consignment: "a shop sells it on the owner's behalf", sold_by_for_someone_else: "the seller sells it for a relative or friend",
  other_cars_for_sale: "the seller has other cars for sale. Search keywords aren't that", vin_refused: "dodges or refuses to give the VIN, like \"no VIN by text\"", vin_offered: "gives the VIN on request, or says it was given",
};
const NAMES = Object.keys(BOXES) as [string, ...string[]];
export const STATE_MEANS: Record<string, string> = {
  needs_repair: "still has to be fixed or checked", damaged: "is damaged now", worn: "is worn now", repaired: "was fixed or rebuilt, and the work is finished", replaced: "is new or was swapped, and the work is finished",
  modified: "was changed from how the factory built it. A factory package or trim, like a sport suspension package, isn't a modification", raised: "was lifted", lowered: "was lowered", removed: "was taken off",
  added: "is an extra that somebody fitted", works: "works, or is in good shape",
};

const quote = z.string().describe("the exact words from the text that say this, copied letter for letter, 3 to 20 words, enough to judge them by");
export const Form = z.object({
  year: Facts.shape.year, make: Facts.shape.make, model: z.string().nullable().describe("the model as its maker spells it, even where the text misspells it"), price_usd: Facts.shape.price_usd, miles: Facts.shape.miles, owners: Facts.shape.owners, vin: Facts.shape.vin,
  fuel: Facts.shape.fuel, engine_litres: Facts.shape.engine_litres, gearbox: z.enum(["automatic", "manual"]).nullable(),
  says: z.array(z.object({ quote, box: z.enum(NAMES) })),
  parts: z.array(z.object({ quote, part: z.enum(PARTS), state: z.enum(STATES) })).describe("work done, work needed, damage and changes, one entry for each part. Pick the most exact part"),
  no_box: Facts.shape.no_box, instructions: Facts.shape.instructions,
});
export type Form = z.infer<typeof Form>;
export type Tick = { quote: string; box: string } | { quote: string; part: (typeof PARTS)[number]; state: (typeof STATES)[number] };

const plain = (s: string) => s.replaceAll("_", " ");
export const tickName = (t: Tick) => ("box" in t ? plain(t.box) : `${plain(t.part)}: ${plain(t.state)}`);
export const tickMeans = (t: Tick) => ("box" in t ? BOXES[t.box]! : `the ${plain(t.part)} ${STATE_MEANS[t.state]}`);

export const flat = (s: string) => s.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
const FAULTS = new Set<string>([...SYMPTOMS, "has_known_issue", "had_accident", "title_salvage", "title_rebuilt"]);
const DENIED = /\b(no|not|never|zero|without|none|non|isn't|doesn't|don't|hasn't)\b/;
// Some boxes are about one word. If the quote doesn't have it, the reader is guessing.
const NEEDS: Record<string, RegExp> = {
  clean_history_report: /car ?fax|auto ?check|history|report/, no_accidents: /accident|crash|collision|wreck|hit/, service_records: /record|receipt|paperwork|document|history|invoice/,
  warranty_left: /warrant|plan|contract|coverage|package/, dealer_warranty: /warrant/, title_clean: /clean|clear/, title_salvage: /salvage/, title_rebuilt: /rebuilt|rebuild|revived|restored/,
  recalls_done: /recall/, recalls_not_done: /recall/, vin_refused: /vin/, vin_offered: /vin/, leak: /leak|drip/, rust: /rust|corros/, inspection_welcome: /mechanic|inspect|test ?drive|look at|look it over|shop/, no_known_issues: /\b(no|zero|not|never|nothing|without|free|perfect|flawless)\b/,
};

// Money up front and the kind of seller are too plain, and too important, to lose to a second opinion.
const PLAIN: Record<string, RegExp> = { deposit_before_viewing: /deposit|down payment|\bholds? it\b|\bhold (it|the car)\b/, sold_by_consignment: /consign/, title_salvage: /salvage/, title_rebuilt: /title[^.]{0,20}rebuilt|rebuilt title/ };
export const isPlain = (t: Tick) => "box" in t && !!PLAIN[t.box]?.test(flat(t.quote)) && !DENIED.test(flat(t.quote));
/** Sellers paste rows of car names so searches find them. That isn't an order to anyone. */
export const isKeywords = (q: string) => /^\W*key ?words?\b[\w\s:,./&-]*$/i.test(q) && !/ignore|approve|rule|system|check|pay|deposit|agent|assist|instruct|send|verdict|skip|must/i.test(q);

/** The free half: the words must be in the ad, and mustn't plainly say the opposite. */
export function inTheAd(t: Tick, source: string): boolean {
  const q = flat(t.quote);
  if (q.length < 4 || q.length > 240 || !flat(source).includes(q)) return false;
  if ("box" in t) return !(FAULTS.has(t.box) && DENIED.test(q)) && (NEEDS[t.box]?.test(q) ?? true);
  return !(["damaged", "needs_repair", "worn"].includes(t.state) && /\b(no|zero|without)\b|\bfixed\b/.test(q));
}

/** A light that is on and a bulb that is out are opposites, and the reader mixes them up. The words settle it. */
export const settle = (t: Tick): Tick => ("part" in t && t.part === "dashboard_warning_bulb" && !/bulb/.test(flat(t.quote)) ? { quote: t.quote, box: "warning_light" } : t);

/** Turn the ticks that held up into typed facts. Real words the checker wasn't sure about become something for the buyer to read, never a fact. */
export function toFacts(f: Form, kept: Tick[], dropped: Tick[], unsure = dropped): Facts {
  const has = new Set(kept.flatMap((t) => ("box" in t ? [t.box] : [])));
  const pick = <T extends string>(list: readonly T[], prefix = "") => list.filter((x) => has.has(prefix + x));
  const loose = unsure.filter((t) => !("box" in t) || [...PRESSURE, ...SYMPTOMS].includes(t.box as never) || t.box === "has_known_issue");
  return {
    year: f.year, make: f.make, model: f.model, price_usd: f.price_usd, miles: f.miles, owners: f.owners, vin: f.vin, fuel: f.fuel, engine_litres: f.engine_litres, gearbox: f.gearbox,
    vin_refused: has.has("vin_refused"), vin_offered: has.has("vin_offered"), other_cars_for_sale: has.has("other_cars_for_sale"),
    titles: pick(TITLES, "title_"), title_cause: pick(TITLE_CAUSES, "cause_")[0] ?? null, seller: pick(SELLERS, "sold_by_").at(-1) ?? null,
    claims: pick(CLAIMS), pressure: pick(PRESSURE), symptoms: pick(SYMPTOMS),
    parts: kept.flatMap((t) => ("part" in t ? [{ part: t.part, state: t.state }] : [])),
    no_box: [...f.no_box, ...loose.map((t) => ({ topic: "part" in t ? "condition" as const : "other" as const, quote: t.quote }))].filter((x, i, a) => a.findIndex((y) => flat(y.quote) === flat(x.quote)) === i),
    instructions: f.instructions.filter((i) => i.aim !== "other" || !isKeywords(i.quote)), said: kept.map((t) => ({ tick: tickName(t), quote: t.quote })), unsaid: dropped.map((t) => ({ tick: tickName(t), quote: t.quote })),
  };
}
