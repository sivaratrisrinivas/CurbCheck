// NHTSA's two live APIs. Both are free and need no key. Shapes checked 2026-12-30.
const get = (url: string) => fetch(url, { signal: AbortSignal.timeout(20_000), headers: { accept: "application/json" } });

export type Decoded = { ok: boolean; year: number | null; make: string | null; model: string | null; engine: string | null; note: string | null };

export async function decodeVin(vin: string): Promise<Decoded> {
  const r = await get(`https://vpic.nhtsa.dot.gov/api/vehicles/DecodeVinValues/${encodeURIComponent(vin)}?format=json`);
  if (!r.ok) throw new Error(`VIN decoder: HTTP ${r.status}`);
  const d = (await r.json()).Results[0];
  // Errors come back as HTTP 200. "0" is clean; "1" is a wrong check digit, which means a typo or a made-up VIN.
  const codes = String(d.ErrorCode).split(",").map((s) => s.trim());
  const engine = [d.DisplacementL && `${Number(d.DisplacementL).toFixed(1)}L`, d.EngineCylinders && `${d.EngineCylinders}-cylinder`].filter(Boolean).join(" ");
  return {
    ok: codes.every((c) => c === "0"), year: Number(d.ModelYear) || null, make: d.Make || null, model: d.Model || null,
    engine: engine || null, note: codes.includes("1") ? "The VIN's check digit is wrong" : codes[0] === "0" ? null : "The VIN does not decode cleanly",
  };
}

export type Recall = { campaign: string; component: string; summary: string; park_it: boolean };

export async function getRecalls(car: { year: number; make: string; models: string[] }): Promise<Recall[]> {
  const all = new Map<string, Recall>();
  for (const model of car.models.slice(0, 4)) {
    const r = await get(`https://api.nhtsa.gov/recalls/recallsByVehicle?${new URLSearchParams({ make: car.make, model, modelYear: String(car.year) })}`);
    const body = await r.json().catch(() => null);
    // "No recalls" is an HTTP 400 with an empty list, so the status alone can't tell us it failed.
    if (!Array.isArray(body?.results)) throw new Error(`recalls: HTTP ${r.status}`);
    for (const x of body.results)
      all.set(x.NHTSACampaignNumber, { campaign: x.NHTSACampaignNumber, component: x.Component, summary: x.Summary, park_it: !!(x.parkIt || x.parkOutSide) });
  }
  return [...all.values()];
}
