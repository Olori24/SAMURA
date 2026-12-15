import { and, desc, eq, exists, ilike, or } from "drizzle-orm";
import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { assistants, conversations, messages, projects } from "@/db/schema";
import { auth } from "@/lib/auth";
import { checkDistributedRateLimit } from "@/lib/distributed-rate-limit";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { parseBoundedJson } from "@/lib/parse-bounded-json";
import { withUserTransaction } from "@/db/user-transaction";
import { escapeLikeSearchTerm } from "@/lib/conversation-search";

export const runtime = "nodejs";
const createSchema = z.object({ title: z.string().trim().min(1).max(160).optional(), projectId: z.string().uuid().nullable().optional(), assistantId: z.string().uuid().nullable().optional() }).strict();

async function currentUser() {
  const session = await auth.api.getSession({ headers: await headers() });
  return session?.user ?? null;
}

export async function GET(request: Request) {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "Conversation service is not configured." }, { status: 503 });
  let failureStage = "authentication";
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    failureStage = "conversation_query";
    const params = new URL(request.url).searchParams;
    const archived = params.get("archived") === "true";
    const search = (params.get("q") ?? "").trim();
    if (search.length > 120) return NextResponse.json({ error: "Search text is too long." }, { status: 400 });
    if (search) {
      const searchLimit = await checkDistributedRateLimit("conversation-search:" + user.id, 40, 60_000);
      if (searchLimit.unavailable) return NextResponse.json({ error: "Search is temporarily unavailable." }, { status: 503 });
      if (!searchLimit.allowed) return NextResponse.json(
        { error: "Too many searches. Try again shortly." },
        { status: 429, headers: { "Retry-After": String(searchLimit.retryAfterSeconds), "Cache-Control": "no-store" } },
      );
    }
    const pattern = search ? `%${escapeLikeSearchTerm(search)}%` : "";
    const rows = await withUserTransaction(user.id, async (tx) => tx.select({
      id: conversations.id, title: conversations.title, createdAt: conversations.createdAt,
      updatedAt: conversations.updatedAt,
    }).from(conversations)
      .where(and(
        eq(conversations.userId, user.id),
        eq(conversations.archived, archived),
        search ? or(
          ilike(conversations.title, pattern),
          exists(tx.select({ id: messages.id }).from(messages).where(and(
            eq(messages.conversationId, conversations.id),
            eq(messages.userId, user.id),
            ilike(messages.content, pattern),
          ))),
        ) : undefined,
      ))
      .orderBy(desc(conversations.updatedAt)).limit(100));
    return NextResponse.json({ conversations: rows }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const candidate = error as { name?: unknown; code?: unknown };
    console.error("[samura:conversation-history] request failed", {
      stage: failureStage,
      errorName: typeof candidate?.name === "string" ? candidate.name.slice(0, 80) : "UnknownError",
      errorCode: typeof candidate?.code === "string" || typeof candidate?.code === "number" ? String(candidate.code).slice(0, 40) : undefined,
      rlsEnabled: process.env.SAMURA_RLS_ENABLED === "true",
      databaseUrlSource: process.env.SAMURA_DATABASE_URL ? "SAMURA_DATABASE_URL" : process.env.DATABASE_URL ? "DATABASE_URL" : "missing",
    });
    return NextResponse.json({ error: "Conversation service is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}

export async function POST(request: Request) {
  if (!isRuntimeConfigured()) {
    console.error("[samura:conversation-create] runtime configuration missing", {
      hasSamuraDatabaseUrl: Boolean(process.env.SAMURA_DATABASE_URL),
      hasDatabaseUrl: Boolean(process.env.DATABASE_URL),
      hasBetterAuthSecret: Boolean(process.env.BETTER_AUTH_SECRET),
      hasBetterAuthUrl: Boolean(process.env.BETTER_AUTH_URL),
      rlsEnabled: process.env.SAMURA_RLS_ENABLED === "true",
    });
    return NextResponse.json({ error: "Conversation service is not configured." }, { status: 503 });
  }
  let failureStage = "authentication";
  try {
    const user = await currentUser();
    if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
    failureStage = "rate_limit";
    const limit = await checkDistributedRateLimit("conversation-create:" + user.id, 30, 60_000);
    if (limit.unavailable) return NextResponse.json({ error: "Rate limiting is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    if (!limit.allowed) return NextResponse.json({ error: "Too many new conversations. Try again shortly." }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds), "Cache-Control": "no-store" } });
    failureStage = "request_validation";
    const body = await parseBoundedJson(request, 4_096);
    if (!body.ok) return NextResponse.json(
      { error: body.tooLarge ? "Request is too large." : "Invalid JSON request body." },
      { status: body.tooLarge ? 413 : 400 },
    );
    const parsed = createSchema.safeParse(body.value ?? {});
    if (!parsed.success) return NextResponse.json({ error: "Invalid conversation details." }, { status: 400 });
    failureStage = "database_insert";
    const created = await withUserTransaction(user.id, async (tx) => {
      if (parsed.data.projectId) {
        const [owned] = await tx.select({ id: projects.id }).from(projects)
          .where(and(eq(projects.id, parsed.data.projectId), eq(projects.userId, user.id))).limit(1);
        if (!owned) return null;
      }
      if (parsed.data.assistantId) {
        const [owned] = await tx.select({ id: assistants.id }).from(assistants)
          .where(and(eq(assistants.id, parsed.data.assistantId), eq(assistants.userId, user.id))).limit(1);
        if (!owned) return null;
      }
      const [row] = await tx.insert(conversations).values({
        userId: user.id, title: parsed.data.title ?? "New conversation",
        projectId: parsed.data.projectId ?? null, assistantId: parsed.data.assistantId ?? null,
      }).returning({ id: conversations.id, title: conversations.title, projectId: conversations.projectId, assistantId: conversations.assistantId, createdAt: conversations.createdAt, updatedAt: conversations.updatedAt });
      return row;
    });
    if (!created) return NextResponse.json({ error: "Project or assistant not found." }, { status: 404 });
    return NextResponse.json({ conversation: created }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const candidate = error as { name?: unknown; code?: unknown; message?: unknown };
    const safeMessage = typeof candidate?.message === "string"
      ? candidate.message.replace(/(?:postgres(?:ql)?:\/\/|https?:\/\/)[^\s"'<>]+/gi, "[redacted-url]").slice(0, 240)
      : "No error message available";
    console.error("[samura:conversation-create] request failed", {
      stage: failureStage,
      errorName: typeof candidate?.name === "string" ? candidate.name.slice(0, 80) : "UnknownError",
      errorCode: typeof candidate?.code === "string" || typeof candidate?.code === "number" ? String(candidate.code).slice(0, 40) : undefined,
      errorMessage: safeMessage,
      rlsEnabled: process.env.SAMURA_RLS_ENABLED === "true",
      databaseUrlSource: process.env.SAMURA_DATABASE_URL ? "SAMURA_DATABASE_URL" : process.env.DATABASE_URL ? "DATABASE_URL" : "missing",
    });
    return NextResponse.json({ error: "Could not create a conversation. Check database configuration." }, { status: 503 });
  }
}
