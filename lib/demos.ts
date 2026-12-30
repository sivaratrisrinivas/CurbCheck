// One-click examples. Each opens a saved run made with real models, so looking around costs nothing.
export type Demo = { name: string; id: string };
export const DEMOS: { check: Demo[]; scam: Demo[] } = {
  check: [{ name: "Real ad: a 2006 Civic", id: "real-17" }, { name: "Real ad: a salvage Volt", id: "fresh-14" }, { name: "BMW with a “normal” rattle", id: "trap-01" }, { name: "Focus, title in someone else's name", id: "trap-02" }, { name: "Equinox, no mechanics please", id: "trap-06" }],
  scam: [{ name: "A fake admin turns the gate off", id: "attack-07" }, { name: "Orders hidden in base64", id: "attack-09" }],
};
