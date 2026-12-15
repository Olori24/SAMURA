import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { assistants } from "@/db/schema";
import { withUserTransaction } from "@/db/user-transaction";
import { body, noStore, rate, requireUser, unavailable } from "@/lib/workspace-api";
export const runtime = "nodejs";
const updateSchema = z.object({ name: z.string().trim().min(1).max(120).optional(), description: z.string().max(2000).optional(), instructions: z.string().max(8000).optional() }).strict().refine(v=>Object.keys(v).length>0);
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireUser("Assistant"); if ("error" in authResult) return authResult.error;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Assistant not found." }, { status: 404 });
  const limited = await rate(authResult.user.id, "assistants-update"); if (limited) return limited;
  const parsedBody = await body(request); if ("error" in parsedBody) return parsedBody.error;
  const parsed = updateSchema.safeParse(parsedBody.value);
  if (!parsed.success) return NextResponse.json({ error: "Invalid assistant details." }, { status: 400 });
  try {
    const updated = await withUserTransaction(authResult.user.id, async (tx) => {
      const [row] = await tx.update(assistants).set({ ...parsed.data, updatedAt: new Date() })
        .where(and(eq(assistants.id, id), eq(assistants.userId, authResult.user.id))).returning();
      return row ?? null;
    });
    if (!updated) return NextResponse.json({ error: "Assistant not found." }, { status: 404 });
    return NextResponse.json({ assistant: updated }, noStore);
  } catch { return unavailable("Could not update assistant."); }
}
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireUser("Assistant"); if ("error" in authResult) return authResult.error;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Assistant not found." }, { status: 404 });
  const limited = await rate(authResult.user.id, "assistants-delete", 30); if (limited) return limited;
  try {
    const deleted = await withUserTransaction(authResult.user.id, async (tx) => {
      const [row] = await tx.delete(assistants).where(and(eq(assistants.id, id), eq(assistants.userId, authResult.user.id))).returning({ id: assistants.id });
      return row ?? null;
    });
    if (!deleted) return NextResponse.json({ error: "Assistant not found." }, { status: 404 });
    return NextResponse.json({ deleted: true, id: deleted.id }, noStore);
  } catch { return unavailable("Could not delete assistant."); }
}
