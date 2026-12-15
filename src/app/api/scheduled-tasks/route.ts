import { asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { scheduledTasks } from "@/db/schema";
import { withUserTransaction } from "@/db/user-transaction";
import { body, noStore, rate, requireUser, unavailable } from "@/lib/workspace-api";
import { nextRun } from "@/lib/workspace-features";
export const runtime = "nodejs";
const createSchema = z.object({
  title: z.string().trim().min(1).max(160),
  prompt: z.string().trim().min(1).max(8000),
  intervalMinutes: z.number().int().min(15).max(43200),
  enabled: z.boolean().default(true),
}).strict();
export async function GET() {
  const authResult = await requireUser("Scheduled task"); if ("error" in authResult) return authResult.error;
  try {
    const rows = await withUserTransaction(authResult.user.id, async (tx) => tx.select().from(scheduledTasks)
      .where(eq(scheduledTasks.userId, authResult.user.id)).orderBy(asc(scheduledTasks.nextRunAt)).limit(100));
    return NextResponse.json({ scheduledTasks: rows, runner: "records-only" }, noStore);
  } catch { return unavailable("Could not load scheduled tasks."); }
}
export async function POST(request: Request) {
  const authResult = await requireUser("Scheduled task"); if ("error" in authResult) return authResult.error;
  const limited = await rate(authResult.user.id, "scheduled-tasks-create", 30); if (limited) return limited;
  const parsedBody = await body(request); if ("error" in parsedBody) return parsedBody.error;
  const parsed = createSchema.safeParse(parsedBody.value);
  if (!parsed.success) return NextResponse.json({ error: "Invalid scheduled task details." }, { status: 400 });
  try {
    const created = await withUserTransaction(authResult.user.id, async (tx) => {
      const [row] = await tx.insert(scheduledTasks).values({
        userId: authResult.user.id, ...parsed.data, nextRunAt: nextRun(new Date(), parsed.data.intervalMinutes),
      }).returning();
      return row;
    });
    return NextResponse.json({ scheduledTask: created, runner: "records-only" }, { status: 201, ...noStore });
  } catch { return unavailable("Could not create scheduled task."); }
}
