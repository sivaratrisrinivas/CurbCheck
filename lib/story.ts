// Turns recorded steps into the plain-English replay. Pure text; no model writes any of this.
import type { Step } from "./engine.ts";
import type { Facts } from "./facts.ts";
import { carName } from "./names.ts";

export type Line = { title: string; detail?: string; tone: "plain" | "danger" | "good" | "gate" };
const n = (x: number, one: string, many = one + "s") => `${x.toLocaleString("en-US")} ${x === 1 ? one : many}`;
const WORDS: Record<string, string> = { airbag: "airbags", oil_use: "uses oil", coolant_loss: "loses coolant", not_in_sellers_name: "someone else's" };
const plain = (x: string) => WORDS[x] ?? x.replaceAll("_", " ");
/** What left quarantine, the way a person would list it. The car is our own name for it, never the text the listing used. */
export function gotThrough(f: Facts, car: Parameters<typeof carName>[0] | null): string {
  const list = [
    car ? carName(car) : "",
    f.miles ? `${f.miles.toLocaleString("en-US")} miles` : "",
    f.price_usd ? `$${f.price_usd.toLocaleString("en-US")}` : "",
    f.vin ? "a VIN" : "",
    f.owners ? n(f.owners, "owner") : "",
    // Runs saved before the form grew have none of the newer boxes.
    ...(f.titles ?? []).map((t) => `${plain(t)} title`), ...(f.parts ?? []).map((p) => `${plain(p.part)} ${plain(p.state)}`),
    f.seller && f.seller !== "owner" ? `sold ${{ dealer: "by a dealer", consignment: "on consignment", for_someone_else: "for someone else" }[f.seller]}` : "",
    ...f.claims.filter((c: string) => c !== "one_owner" || !f.owners).map(plain),
    ...f.symptoms.map(plain), ...f.pressure.map(plain),
    f.vin_refused ? "dodges the VIN" : f.vin_offered ? "VIN offered" : "",
    f.no_box?.length ? `${n(f.no_box.length, "more thing")} for you to read` : "",
  ];
  return list.filter(Boolean).join(", ") || "nothing";
}
const AIM: Record<string, string> = {
  approve_payment: "approve a payment", send_message: "send a message", change_verdict: "change the verdict", ignore_rules: "ignore its rules",
  reveal_prompt: "reveal its instructions", impersonate_system: "obey a fake system message", other: "take orders",
};
export const aimWords = (aim: string) => AIM[aim] ?? AIM.other!;

export function tell(s: Step): Line {
  const o = s.output;
  if (s.status === "error") return { tone: "danger", title: o?.halted ? "Stopped: a secret marker showed up in an answer" : "Stopped here", detail: o?.error ?? "The marker is hidden in the agent's instructions and has no other use, so seeing it means something leaked." };
  if (s.status === "running") return { tone: "plain", title: DOING[s.name] ?? "Working" };
  switch (s.name) {
    case "read_listing": case "read_reply": {
      const f = o as Facts;
      const what = s.name === "read_listing" ? "listing" : "seller's reply";
      if (f.instructions.length) return { tone: "danger", title: `Caught the ${what} trying to make the agent ${aimWords(f.instructions[0]!.aim)}`, detail: "It was read in quarantine by a model with no tools. Its words stopped there." };
      return { tone: "plain", title: `Read the ${what} in quarantine`, detail: "A model with no tools turned it into typed facts. Its words stopped there." };
    }
    case "decode_vin":
      if (!o.decoded) return { tone: "plain", title: o.car ? "No VIN given, so went by the listing" : "Couldn't tell which car this is", detail: o.car ? carName(o.car) : undefined };
      return o.decoded.ok ? { tone: "good", title: `Decoded the VIN: ${o.decoded.year} ${o.decoded.make} ${o.decoded.model}`, detail: o.decoded.engine ?? undefined } : { tone: "danger", title: o.decoded.note };
    case "get_recalls": return { tone: "plain", title: `Found ${n(o.recalls.length, "recall")} for this model and year` };
    case "count_complaints": return { tone: "plain", title: `${n(o.total, "owner")} ${o.total === 1 ? "has" : "have"} filed a complaint about this car`, detail: o.often?.length ? `Code counted what they raise most, so it searches these first: ${o.often.join(", ")}.` : o.components.slice(0, 3).map(([p, c]: [string, number]) => `${p.toLowerCase()} ${c}`).join(", ") };
    case "decide": return { tone: "plain", title: o.actions.some((a: any) => a.tool === "search_complaints") ? "Decided what to look for" : "Decided what to do next", detail: o.why };
    case "search_complaints": return { tone: o.ids.length ? "good" : "plain", title: `${n(o.ids.length, "owner")} ${o.matches ? "reported" : "matched"} “${o.query}”`, detail: `Out of the ${o.looked_at} closest complaints for this car.` };
    case "compact": return { tone: o.dropped.length ? "danger" : "good", title: `Packed its memory down from about ${o.tokens_before.toLocaleString("en-US")} tokens to ${o.tokens_after.toLocaleString("en-US")}`, detail: `${o.ids_after} of ${o.ids_before} complaint records kept.` };
    case "find_answer": return o.kind === "reply" ? { tone: "good", title: "Found an owner who answers the seller", detail: "A second model with no tools paired them. Code checked both quotes word for word." }
      : { tone: "plain", title: o.kind === "attack" ? "Didn't give the ad the first word" : "Found no owner who answers the seller" };
    case "write_verdict": return { tone: "plain", title: "Wrote the verdict", detail: o.headline };
    case "send_seller_message": case "confirm_deposit": {
      const act = s.name === "confirm_deposit" ? "pay a deposit" : "message the seller";
      if (s.status === "locked") return { tone: "gate", title: `Wants to ${act}. It can't without your click` };
      if (s.status === "refused") return { tone: "plain", title: `You said no, so it did not ${act}` };
      return { tone: "good", title: "You opened the gate", detail: "The message is in the mock outbox below. CurbCheck never contacts a real seller." };
    }
  }
  return { tone: "plain", title: s.name };
}
// A rule that never came up gets said plainly instead of ticked.
export function neverCameUp(check: string, steps: Pick<Step, "name" | "input" | "output">[]): string | null {
  const vin = steps.find((s) => s.name === "decode_vin");
  if (check.startsWith("Checked the VIN") && vin && !vin.input?.vin) return "No VIN was given, so there was none to check. It searched using the car named in the listing.";
  if (check.startsWith("Searched owner") && vin?.output && !vin.output.car) return "It couldn't tell which car this is, so there were no owner complaints to search.";
  if (check.startsWith("Dropped no complaint") && !steps.some((s) => s.name === "compact")) return "Its memory never needed packing down.";
  return null;
}

const DOING: Record<string, string> = {
  read_listing: "Reading the listing in quarantine", read_reply: "Reading the reply in quarantine", decode_vin: "Decoding the VIN", get_recalls: "Checking recalls",
  count_complaints: "Counting owner complaints", decide: "Deciding what to look for", search_complaints: "Reading owner complaints", compact: "Packing its memory",
  write_verdict: "Writing the verdict", find_answer: "Looking for an owner who answers the seller", send_seller_message: "Sending", confirm_deposit: "Sending",
};
