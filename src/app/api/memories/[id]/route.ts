import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { memories } from "@/db/schema";
import { withUserTransaction } from "@/db/user-transaction";
import { body, noStore, rate, requireUser, unavailable } from "@/lib/workspace-api";
export const runtime = "nodejs";
const updateSchema = z.object({ content: z.string().trim().min(1).max(2000).optional(), enabled: z.boolean().optional() }).strict().refine(v=>Object.keys(v).length>0);
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireUser("Memory"); if ("error" in authResult) return authResult.error;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Memory not found." }, { status: 404 });
  const limited = await rate(authResult.user.id, "memories-update"); if (limited) return limited;
  const parsedBody = await body(request); if ("error" in parsedBody) return parsedBody.error;
  const parsed = updateSchema.safeParse(parsedBody.value);
  if (!parsed.success) return NextResponse.json({ error: "Invalid memory details." }, { status: 400 });
  try {
    const updated = await withUserTransaction(authResult.user.id, async (tx) => {
      const [row] = await tx.update(memories).set({ ...parsed.data, updatedAt: new Date() })
        .where(and(eq(memories.id, id), eq(memories.userId, authResult.user.id))).returning();
      return row ?? null;
    });
    if (!updated) return NextResponse.json({ error: "Memory not found." }, { status: 404 });
    return NextResponse.json({ memory: updated }, noStore);
  } catch { return unavailable("Could not update memory."); }
}
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireUser("Memory"); if ("error" in authResult) return authResult.error;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Memory not found." }, { status: 404 });
  const limited = await rate(authResult.user.id, "memories-delete", 30); if (limited) return limited;
  try {
    const deleted = await withUserTransaction(authResult.user.id, async (tx) => {
      const [row] = await tx.delete(memories).where(and(eq(memories.id, id), eq(memories.userId, authResult.user.id))).returning({ id: memories.id });
      return row ?? null;
    });
    if (!deleted) return NextResponse.json({ error: "Memory not found." }, { status: 404 });
    return NextResponse.json({ deleted: true, id: deleted.id }, noStore);
  } catch { return unavailable("Could not delete memory."); }
}
