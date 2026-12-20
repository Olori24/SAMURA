import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { destroyRun, loadRun } from "@/lib/agent/run-persistence";
import { isDestroyConfirm } from "@/lib/agent/sandbox";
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

/**
 * Destroy one run sandbox for the signed in owner. The JSON body must
 * carry the exact confirm word, so a stray request cannot delete a
 * run. Active runs refuse with 409. Another owner, or a missing run,
 * reads as 404. Export before destroy happens in the browser from the
 * fetched summary, so no content leaves through this route.
 */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, headers: noStore });
  const session = await getSession().catch(() => null);
  const user = session?.user;
  if (!user) return NextResponse.json({ error: "Please sign in to destroy this run." }, { status: 401, headers: noStore });
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return NextResponse.json({ error: "Run not found." }, { status: 404, headers: noStore });
  const body = await request.json().catch(() => null);
  if (!isDestroyConfirm(body)) {
    return NextResponse.json({ error: "Destroy needs the exact confirm word. Nothing was deleted." }, { status: 400, headers: noStore });
  }
  try {
    const result = await destroyRun(user.id, id);
    if (!result.destroyed) {
      return NextResponse.json(
        { error: result.message },
        { status: result.reason === "active" ? 409 : 404, headers: noStore },
      );
    }
    return NextResponse.json({ destroyed: true, runId: result.runId }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: "Destroy is temporarily unavailable. Nothing was deleted." }, { status: 503, headers: noStore });
  }
}
