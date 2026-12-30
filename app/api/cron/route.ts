import { NextResponse } from "next/server";
import { work } from "@/lib/deps";

export const maxDuration = 300;
export const dynamic = "force-dynamic";
/**
 * Once a day (the most Vercel's free plan allows): finish runs whose worker died while nobody was watching.
 * It needs no password. All it can do is finish work that is already queued, under the same spending caps.
 */
export async function GET() {
  return NextResponse.json({ steps: await work(undefined, 240_000) });
}
