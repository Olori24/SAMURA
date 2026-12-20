import { NextResponse } from "next/server";
import { executeScheduledTask, findDueTasks, isCronAuthorized } from "@/lib/scheduled-runner";
import { processAgentQueue } from "@/lib/agent/worker";

export const runtime = "nodejs";
export const maxDuration = 300;
const noStore = { headers: { "Cache-Control": "no-store" } };

// Vercel Cron entry point (see vercel.json). Requires CRON_SECRET in the
// production environment; without it the runner honestly reports disabled
// instead of running unauthenticated.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: "Scheduled runner is not configured: CRON_SECRET is not set.", runner: "disabled" },
      { status: 503, ...noStore },
    );
  }
  if (!isCronAuthorized(request.headers.get("authorization"), secret)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401, ...noStore });
  }
  const now = new Date();
  const due = await findDueTasks(now, 5);
  const results = [];
  for (const task of due) {
    const r = await executeScheduledTask(task, "cron", now);
    results.push({ taskId: r.taskId, status: r.status });
  }
  const agentQueue = await processAgentQueue(2).catch(() => ({ discovered: 0, results: [] }));
  return NextResponse.json({ runner: "active", checkedAt: now.toISOString(), due: due.length, results, agentQueue }, noStore);
}
