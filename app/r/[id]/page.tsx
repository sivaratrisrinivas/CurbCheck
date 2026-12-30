import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { isOwner } from "@/lib/approval";
import { viewRun } from "@/lib/view";
import Replay from "./replay";

export const dynamic = "force-dynamic";
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const key = (await cookies()).get(`cc_${id}`)?.value;
  const view = await viewRun(id, !!key && isOwner(id, key));
  if (!view) notFound();
  return <Replay first={view} />;
}
