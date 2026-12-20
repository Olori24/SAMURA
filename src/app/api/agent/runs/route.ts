import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { listRuns } from "@/lib/agent/run-persistence";
import { runSummary } from "@/lib/agent/run-store";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "no-store" };

/**
 * Durable run history for the signed in owner. The watchdog view is
 * applied here: active runs with a stale heartbeat read as blocked
 * and resumable, so a restart or deploy never leaves a run spinning.
 */
export async function GET() {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, headers: noStore });
  const session = await getSession().catch(() => null);
  const user = session?.user;
  if (!user) return NextResponse.json({ error: "Please sign in to see run history." }, { status: 401, headers: noStore });
  try {
    const runs = await listRuns(user.id, 20);
    const now = new Date();
    return NextResponse.json({ runs: runs.map((run) => { const summary = runSummary(run, now); return { ...summary, answer: null, hasAnswer: Boolean(summary.answer), answerChars: summary.answer?.length ?? 0 }; }) }, { headers: noStore });
  } catch {
    return NextResponse.json({ error: "Run history is temporarily unavailable." }, { status: 503, headers: noStore });
  }
}
