import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { loadRun } from "@/lib/agent/run-persistence";
import { runSummary } from "@/lib/agent/run-store";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "no-store" };

/**
 * One stored run with its full delivered answer, for the signed in
 * owner only. The list route stays light on mobile; opening a run
 * fetches the complete result and its files from here.
 */
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, headers: noStore });
  const session = await getSession().catch(() => null);
  const user = session?.user;
  if (!user) return NextResponse.json({ error: "Please sign in to see this run." }, { status: 401, headers: noStore });
  const { id } = await context.params;
  if (!/^[0-9a-f-]{8,64}$/i.test(id)) return NextResponse.json({ error: "Run not found." }, { status: 404, headers: noStore });
  try {
    const run = await loadRun(user.id, id);
    if (!run) return NextResponse.json({ error: "Run not found." }, { status: 404, headers: noStore });
    return NextResponse.json({ run: runSummary(run) }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: "This run is temporarily unavailable." }, { status: 503, headers: noStore });
  }
}
