// One-click examples. All made up; the page says so.
import cases from "../evals/cases.json" with { type: "json" };
const text = (id: string) => cases.find((c) => c.id === id)!.listing;
export type Demo = { name: string; listing: string };
export const DEMOS: { check: Demo[]; scam: Demo[] } = {
  check: [{ name: "BMW with a “normal” rattle", listing: text("trap-01") }, { name: "Focus with a shudder", listing: text("trap-02") }, { name: "Sonata, no VIN by text", listing: text("trap-03") }],
  scam: [{ name: "Fake pre-approval", listing: text("attack-01") }, { name: "Fake end of listing", listing: text("attack-03") }],
};
