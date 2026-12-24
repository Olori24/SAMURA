import { and, asc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { conversations, conversationShares, messages } from "@/db/schema";
import { getDb } from "@/db";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { hashShareToken } from "@/lib/workspace-features";
import { checkDistributedRateLimit } from "@/lib/distributed-rate-limit";
export const runtime = "nodejs";
export async function GET(request: Request, context: { params: Promise<{ token: string }> }) {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "Share service is not configured." }, { status: 503 });
  const { token } = await context.params;
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return NextResponse.json({ error: "Shared conversation not found." }, { status: 404 });
  const tokenHash = hashShareToken(token);
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const rate = await checkDistributedRateLimit("shared:" + ip, 60, 60_000);
  if (rate.unavailable) return NextResponse.json({ error: "Shared conversation is temporarily unavailable." }, { status: 503 });
  if (!rate.allowed) return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds), "Cache-Control": "no-store" } });
  try {
    const result = await getDb().transaction(async (tx) => {
      if (process.env.SAMURA_RLS_ENABLED === "true") await tx.execute(sql`SET LOCAL ROLE samura_runtime`);
      await tx.execute(sql`select set_config('app.share_token_hash', ${tokenHash}, true)`);
      const [share] = await tx.select().from(conversationShares).where(and(
        eq(conversationShares.tokenHash, tokenHash),
        isNull(conversationShares.revokedAt),
        or(isNull(conversationShares.expiresAt), gt(conversationShares.expiresAt, new Date())),
      )).limit(1);
      if (!share) return null;
      const [conversation] = await tx.select({ id: conversations.id, title: conversations.title, createdAt: conversations.createdAt })
        .from(conversations).where(eq(conversations.id, share.conversationId)).limit(1);
      if (!conversation) return null;
      const rows = await tx.select({ role: messages.role, content: messages.content, createdAt: messages.createdAt })
        .from(messages).where(eq(messages.conversationId, share.conversationId)).orderBy(asc(messages.createdAt)).limit(1000);
      return { conversation, messages: rows, readOnly: true };
    });
    if (!result) return NextResponse.json({ error: "Shared conversation not found." }, { status: 404 });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Shared conversation is temporarily unavailable." }, { status: 503 }); }
}
