import { and, asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { conversations, messages } from "@/db/schema";
import { withUserTransaction } from "@/db/user-transaction";
import { noStore, rate, requireUser, unavailable } from "@/lib/workspace-api";
import { forkTitle } from "@/lib/workspace-features";
export const runtime = "nodejs";
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireUser("Conversation"); if ("error" in authResult) return authResult.error;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  const limited = await rate(authResult.user.id, "conversation-fork", 30); if (limited) return limited;
  try {
    const forked = await withUserTransaction(authResult.user.id, async (tx) => {
      const [source] = await tx.select().from(conversations)
        .where(and(eq(conversations.id, id), eq(conversations.userId, authResult.user.id))).limit(1);
      if (!source) return null;
      const rows = await tx.select().from(messages)
        .where(and(eq(messages.conversationId, id), eq(messages.userId, authResult.user.id)))
        .orderBy(asc(messages.createdAt)).limit(1000);
      const [created] = await tx.insert(conversations).values({
        userId: authResult.user.id, title: forkTitle(source.title),
        projectId: source.projectId, assistantId: source.assistantId,
      }).returning();
      if (rows.length) await tx.insert(messages).values(rows.map((row) => ({
        conversationId: created.id, userId: authResult.user.id, role: row.role,
        content: row.content, status: row.status,
      })));
      return { conversation: created, copiedMessages: rows.length };
    });
    if (!forked) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    return NextResponse.json(forked, { status: 201, ...noStore });
  } catch { return unavailable("Could not fork conversation."); }
}
