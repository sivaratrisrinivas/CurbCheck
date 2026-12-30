import { cookies, headers } from "next/headers";
import { after, NextResponse } from "next/server";
import { hashIp, ownerKey } from "@/lib/approval";
import { q } from "@/lib/db";
import { ready, work } from "@/lib/deps";
import { createRun, LIMITS } from "@/lib/engine";

export const maxDuration = 300;
const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req: Request) {
  if (!ready()) return no("CurbCheck isn't connected to its models yet, so it can't check a car right now.", 503);
  const b = await req.json().catch(() => null);
  const listing = typeof b?.listing === "string" ? b.listing.trim() : "";
  const vin = typeof b?.vin === "string" && b.vin.trim() ? b.vin.trim().slice(0, 40) : null;
  if (listing.length < 20) return no("Paste the listing's text first. A sentence or two is enough.");
  if (listing.length > LIMITS.listing) return no(`That's over ${LIMITS.listing.toLocaleString("en-US")} characters. Paste just the listing.`);

  // Vercel sets this header itself, so a visitor can't choose it.
  const ip = hashIp((await headers()).get("x-real-ip") ?? "local");
  const [c] = await q("select count(*) n from runs where ip_hash = $1 and created_at > now() - interval '1 day'", [ip]);
  if (c.n >= LIMITS.runs_per_ip_day) return no(`You've used today's ${LIMITS.runs_per_ip_day} checks. They reset within a day.`, 429);

  const id = await createRun(listing, vin, b.kind === "scam" ? "scam" : "check", ip);
  (await cookies()).set(`cc_${id}`, ownerKey(id), { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 60 });
  after(() => work(id));
  return NextResponse.json({ id });
}
