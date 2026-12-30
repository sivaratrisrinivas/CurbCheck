import { cookies } from "next/headers";
import { after, NextResponse } from "next/server";
import { isOwner } from "@/lib/approval";
import { work } from "@/lib/deps";
import { addReply, approve, decline, getSteps, LIMITS } from "@/lib/engine";
import { viewRun } from "@/lib/view";

export const maxDuration = 300;
type Ctx = { params: Promise<{ id: string }> };
const owns = async (id: string) => { const key = (await cookies()).get(`cc_${id}`)?.value; return !!key && isOwner(id, key); };

export async function GET(_: Request, { params }: Ctx) {
  const { id } = await params;
  const view = await viewRun(id, await owns(id));
  if (!view) return NextResponse.json({ error: "No such check." }, { status: 404 });
  // If the worker that had this run died, whoever is watching the page picks it back up.
  if (view.status === "ready") after(() => work(id));
  return NextResponse.json(view);
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const no = (error: string, status: number) => NextResponse.json({ error }, { status });
  if (!(await owns(id))) return no("Only the person who started this check can do that.", 403);
  const b = await req.json().catch(() => ({}));
  let ok = false;
  if (b.do === "approve") ok = await approve(id, Number(b.seq), String(b.token ?? ""));
  else if (b.do === "decline") ok = await decline(id, Number(b.seq));
  else if (b.do === "reply") {
    const reply = String(b.reply ?? "").trim();
    if (!reply || reply.length > LIMITS.reply) return no(`Paste a reply of up to ${LIMITS.reply.toLocaleString("en-US")} characters.`, 400);
    ok = await addReply(id, reply);
  }
  if (!ok) return no("That's no longer waiting. Reload to see where it stands.", 409);
  after(() => work(id));
  return NextResponse.json({ ok, steps: (await getSteps(id)).length });
}
