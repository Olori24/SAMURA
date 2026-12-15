import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { conversations, conversationShares } from "@/db/schema";
import { withUserTransaction } from "@/db/user-transaction";
import { body, noStore, rate, requireUser, unavailable } from "@/lib/workspace-api";
import { createShareToken } from "@/lib/workspace-features";
export const runtime = "nodejs";
const shareSchema = z.object({ expiresInDays: z.number().int().min(1).max(365).optional() }).strict();
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireUser("Conversation share"); if ("error" in authResult) return authResult.error;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  const limited = await rate(authResult.user.id, "conversation-share", 30); if (limited) return limited;
  const parsedBody = await body(request, 4096); if ("error" in parsedBody) return parsedBody.error;
  const parsed = shareSchema.safeParse(parsedBody.value ?? {});
  if (!parsed.success) return NextResponse.json({ error: "Invalid share details." }, { status: 400 });
  const { token, tokenHash } = createShareToken();
  const expiresAt = parsed.data.expiresInDays ? new Date(Date.now() + parsed.data.expiresInDays * 86400000) : null;
  try {
    const created = await withUserTransaction(authResult.user.id, async (tx) => {
      const [conversation] = await tx.select({ id: conversations.id }).from(conversations)
        .where(and(eq(conversations.id, id), eq(conversations.userId, authResult.user.id))).limit(1);
      if (!conversation) return null;
      const [row] = await tx.insert(conversationShares).values({
        conversationId: id, userId: authResult.user.id, tokenHash, expiresAt,
      }).returning({ id: conversationShares.id, expiresAt: conversationShares.expiresAt, createdAt: conversationShares.createdAt });
      return row;
    });
    if (!created) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    return NextResponse.json({ share: created, token, path: `/api/shared/${token}` }, { status: 201, ...noStore });
  } catch { return unavailable("Could not create share link."); }
}
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const authResult = await requireUser("Conversation share"); if ("error" in authResult) return authResult.error;
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
  const limited = await rate(authResult.user.id, "conversation-share-revoke", 30); if (limited) return limited;
  try {
    const revoked = await withUserTransaction(authResult.user.id, async (tx) => tx.update(conversationShares)
      .set({ revokedAt: new Date() })
      .where(and(eq(conversationShares.conversationId, id), eq(conversationShares.userId, authResult.user.id), isNull(conversationShares.revokedAt)))
      .returning({ id: conversationShares.id }));
    return NextResponse.json({ revoked: revoked.length }, noStore);
  } catch { return unavailable("Could not revoke share links."); }
}
