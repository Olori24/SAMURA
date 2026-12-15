import { and, asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { conversations, messages } from "@/db/schema";
import { withUserTransaction } from "@/db/user-transaction";
import { requireUser, unavailable } from "@/lib/workspace-api";
import { conversationMarkdown } from "@/lib/workspace-features";
export const runtime = "nodejs";
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireUser("Conversation export"); if ("error" in authResult) return authResult.error;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  try {
    const result = await withUserTransaction(authResult.user.id, async (tx) => {
      const [conversation] = await tx.select().from(conversations)
        .where(and(eq(conversations.id, id), eq(conversations.userId, authResult.user.id))).limit(1);
      if (!conversation) return null;
      const rows = await tx.select().from(messages)
        .where(and(eq(messages.conversationId, id), eq(messages.userId, authResult.user.id)))
        .orderBy(asc(messages.createdAt)).limit(5000);
      return { conversation, rows };
    });
    if (!result) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    return new NextResponse(conversationMarkdown(result.conversation.title, result.rows), {
      headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="samura-conversation-${id}.md"` },
    });
  } catch { return unavailable("Could not export conversation."); }
}
