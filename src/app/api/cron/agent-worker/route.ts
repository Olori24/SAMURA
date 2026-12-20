import { NextResponse } from "next/server";
import { isCronAuthorized } from "@/lib/scheduled-runner";
import { processAgentQueue } from "@/lib/agent/worker";

export const runtime = "nodejs";
export const maxDuration = 300;
const noStore = { headers: { "Cache-Control": "no-store" } };

/**
 * Background agent worker entry point (see vercel.json crons).
 * Requires CRON_SECRET; without it the worker honestly reports
 * disabled instead of running unauthenticated. Discovers queued,
 * retry due and heartbeat stale runs, claims each atomically, and
 * executes owner scoped with approval gates. Response carries run
 * ids and states only, never goals, answers or secrets.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "Agent worker is not configured: CRON_SECRET is not set.", worker: "disabled" },
      { status: 503, ...noStore },
    );
  }
  if (!isCronAuthorized(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401, ...noStore });
  }
  const now = new Date();
  const { discovered, results } = await processAgentQueue(3);
  return NextResponse.json(
    { worker: "active", checkedAt: now.toISOString(), discovered, results },
    noStore,
  );
}
