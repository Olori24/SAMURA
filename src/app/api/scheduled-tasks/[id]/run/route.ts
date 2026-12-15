import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { scheduledTasks } from "@/db/schema";
import { withUserTransaction } from "@/db/user-transaction";
import { executeScheduledTask } from "@/lib/scheduled-runner";
import { noStore, rate, requireUser, unavailable } from "@/lib/workspace-api";

export const runtime = "nodejs";
export const maxDuration = 120;

// Run one of your scheduled tasks right now; the result is saved as a
// document and recorded in run history, exactly like a cron run.
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireUser("Scheduled task"); if ("error" in authResult) return authResult.error;
  const limited = await rate(authResult.user.id, "scheduled-tasks-run", 10); if (limited) return limited;
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid task id." }, { status: 400 });
  try {
    const [task] = await withUserTransaction(authResult.user.id, async (tx) => tx.select().from(scheduledTasks)
      .where(and(eq(scheduledTasks.id, id), eq(scheduledTasks.userId, authResult.user.id))).limit(1));
    if (!task) return NextResponse.json({ error: "Scheduled task not found." }, { status: 404 });
    const result = await executeScheduledTask(task, "manual");
    return NextResponse.json({ run: result }, { status: result.status === "failed" ? 502 : 200, ...noStore });
  } catch { return unavailable("Could not run the scheduled task."); }
}
