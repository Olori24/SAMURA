import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { scheduledTasks } from "@/db/schema";
import { withUserTransaction } from "@/db/user-transaction";
import { body, noStore, rate, requireUser, unavailable } from "@/lib/workspace-api";
import { nextRun } from "@/lib/workspace-features";
export const runtime = "nodejs";
const updateSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  prompt: z.string().trim().min(1).max(8000).optional(),
  intervalMinutes: z.number().int().min(15).max(43200).optional(),
  enabled: z.boolean().optional(),
}).strict().refine((v) => Object.keys(v).length > 0);
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireUser("Scheduled task"); if ("error" in authResult) return authResult.error;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Scheduled task not found." }, { status: 404 });
  const limited = await rate(authResult.user.id, "scheduled-tasks-update"); if (limited) return limited;
  const parsedBody = await body(request); if ("error" in parsedBody) return parsedBody.error;
  const parsed = updateSchema.safeParse(parsedBody.value);
  if (!parsed.success) return NextResponse.json({ error: "Invalid scheduled task details." }, { status: 400 });
  try {
    const updated = await withUserTransaction(authResult.user.id, async (tx) => {
      const [row] = await tx.update(scheduledTasks).set({
        ...parsed.data,
        ...(parsed.data.intervalMinutes ? { nextRunAt: nextRun(new Date(), parsed.data.intervalMinutes) } : {}),
        updatedAt: new Date(),
      }).where(and(eq(scheduledTasks.id, id), eq(scheduledTasks.userId, authResult.user.id))).returning();
      return row ?? null;
    });
    if (!updated) return NextResponse.json({ error: "Scheduled task not found." }, { status: 404 });
    return NextResponse.json({ scheduledTask: updated, runner: "records-only" }, noStore);
  } catch { return unavailable("Could not update scheduled task."); }
}
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireUser("Scheduled task"); if ("error" in authResult) return authResult.error;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Scheduled task not found." }, { status: 404 });
  const limited = await rate(authResult.user.id, "scheduled-tasks-delete", 30); if (limited) return limited;
  try {
    const deleted = await withUserTransaction(authResult.user.id, async (tx) => {
      const [row] = await tx.delete(scheduledTasks).where(and(eq(scheduledTasks.id, id), eq(scheduledTasks.userId, authResult.user.id))).returning({ id: scheduledTasks.id });
      return row ?? null;
    });
    if (!deleted) return NextResponse.json({ error: "Scheduled task not found." }, { status: 404 });
    return NextResponse.json({ deleted: true, id: deleted.id }, noStore);
  } catch { return unavailable("Could not delete scheduled task."); }
}
