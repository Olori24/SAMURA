import OpenAI from "openai";
import { and, asc, desc, eq, gt, inArray, lt, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { withUserTransaction } from "@/db/user-transaction";
import { accounts, conversations, memories, messages, projects, usageRecords } from "@/db/schema";
import { getSession } from "@/lib/session";
import { checkDistributedRateLimit } from "@/lib/distributed-rate-limit";
import { getServerEnv } from "@/lib/env";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { parseBoundedJson } from "@/lib/parse-bounded-json";
import { createAIClient, createChatAIClients } from "@/lib/ai/provider";
import { composeMessageWithAttachment, connectorGrounding, validateChatAttachment, CHAT_ATTACHMENT_MAX_CHARS } from "@/lib/chat-tools";
import { geminiGroundedSearch } from "@/lib/research/gemini-grounded";
import { linkAbortSignal } from "@/lib/abort-signal";
import { buildProviderMessages } from "@/lib/ai/provider-messages";
import { continuationMessages, needsContinuation } from "@/lib/ai/complete-output";
import { describeAttemptError, firstTokenBudgetMs, openWithFirstToken, type ProviderAttemptLog } from "@/lib/ai/first-token";

export const runtime = "nodejs";
export const maxDuration = 300;

const requestSchema = z.object({
  conversationId: z.string().uuid(),
  message: z.string().trim().min(1).max(48000),
  requestId: z.string().uuid(),
  editMessageId: z.string().uuid().optional(),
  mode: z.enum(["chat", "code"]).default("chat"),
  modelId: z.string().trim().min(1).max(200).optional(),
  research: z.boolean().default(false),
  projectId: z.string().uuid().optional(),
  connectorFocus: z.enum(["GitHub", "Vercel", "Google Drive", "Slack"]).optional(),
  attachment: z.object({
    name: z.string().trim().min(1).max(180),
    content: z.string().min(1).max(CHAT_ATTACHMENT_MAX_CHARS),
  }).optional(),
});

export async function POST(request: Request) {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet. Add database and authentication settings." }, { status: 503 });
  const session = await getSession().catch(() => null);
  const user = session?.user;
  if (!user) return NextResponse.json({ error: "Please sign in to use SAMURA Chat." }, { status: 401 });

  const env = getServerEnv();
  const rate = await checkDistributedRateLimit("chat:" + user.id, env.SAMURA_MAX_REQUESTS_PER_MINUTE, 60_000);
  if (rate.unavailable) return NextResponse.json({ error: "Rate limiting is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  if (!rate.allowed) return NextResponse.json({ error: "You've reached the request limit. Please wait a minute and try again." }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds), "Cache-Control": "no-store" } });

  let ai: ReturnType<typeof createAIClient>;
  try {
    ai = createAIClient(env);
  } catch (error) {
    // Keep diagnostics server-side and bounded. Strip URLs and common credential
    // assignments before emitting anything to trusted server logs.
    const rawMessage = error instanceof Error ? error.message : "";
    const safeMessage = rawMessage
      .replace(/https?:\/\/[^\s"'<>]+/gi, "[redacted-url]")
      .replace(/(api[_-]?key|token|authorization|secret|password)(\s*[:=]\s*)[^\s,;]+/gi, "$1$2[redacted]")
      .slice(0, 300);
    console.error("[SAMURA] AI client configuration failed:", safeMessage || "No diagnostic message available.");
    return NextResponse.json(
      { error: "The AI service is not configured correctly. Please try again later or contact support." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  const body = await parseBoundedJson(request, 360_000);
  if (!body.ok) return NextResponse.json(
    { error: body.tooLarge ? "That message is too long. The limit is 48,000 characters. Shorten it and try again." : "Invalid JSON request body." },
    { status: body.tooLarge ? 413 : 400 },
  );
  const parsed = requestSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Invalid message. Check the conversation and message fields." }, { status: 400 });
  if (parsed.data.message.length > env.SAMURA_MAX_INPUT_CHARS) return NextResponse.json({ error: "That message is too long. Please shorten it and try again." }, { status: 413 });
  if (parsed.data.attachment) {
    const attachmentError = validateChatAttachment(parsed.data.attachment);
    if (attachmentError) return NextResponse.json({ error: attachmentError }, { status: 400 });
  }
  const storedMessage = composeMessageWithAttachment(parsed.data.message, parsed.data.attachment);
  // Model pick validated before anything is persisted: an unconfigured
  // model id is rejected honestly, never silently swapped.
  const chatCandidates = createChatAIClients(env, parsed.data.modelId);
  if (!chatCandidates) {
    return NextResponse.json({ error: "That model is not configured on SAMURA. Pick Auto or a listed model." }, { status: 400 });
  }
  let researchContext: string | undefined;
  if (parsed.data.research) {
    if (!env.GEMINI_API_KEY || !env.SAMURA_GEMINI_GROUNDING_ENABLED) {
      return NextResponse.json({ error: "Web research is not configured on SAMURA yet. Turn research off or use Studio Research." }, { status: 503 });
    }
    const researchRate = await checkDistributedRateLimit("research:" + user.id, 5, 60_000);
    if (researchRate.unavailable) return NextResponse.json({ error: "Research is temporarily unavailable." }, { status: 503 });
    if (!researchRate.allowed) return NextResponse.json({ error: "You've reached the research limit. Try again in a minute." }, { status: 429, headers: { "Retry-After": String(researchRate.retryAfterSeconds) } });
    try {
      const grounded = await geminiGroundedSearch({
        apiKey: env.GEMINI_API_KEY,
        model: env.SAMURA_GEMINI_MODEL,
        query: parsed.data.message.slice(0, 500),
        timeoutMs: 40_000,
      });
      researchContext = grounded.answer + "\n\nSources:\n" + grounded.sources
        .map((source, index) => "[" + (index + 1) + "] " + source.title + " " + source.url)
        .join("\n");
    } catch {
      return NextResponse.json({ error: "Web research could not complete. Your message was not sent; retry or turn research off." }, { status: 502 });
    }
  }

  type ChatSetup =
    | { status: "not_found" }
    | { status: "not_latest" }
    | { status: "duplicate" }
    | {
        status: "ok";
        conversation: { id: string; title: string };
        userMessage: { id: string };
        history: Array<{ role: string; content: string }>;
        editState?: { targetId: string; snapshotIds: string[] };
      };
  let setup: ChatSetup;
  try {
    setup = await withUserTransaction(user.id, async (tx) => {
      const [conversation] = await tx.select({ id: conversations.id, title: conversations.title })
        .from(conversations).where(and(eq(conversations.id, parsed.data.conversationId), eq(conversations.userId, user.id))).limit(1).for("update");
      if (!conversation) return { status: "not_found" as const };

      const [existing] = await tx.select({ id: messages.id })
        .from(messages).where(and(eq(messages.userId, user.id), eq(messages.requestId, parsed.data.requestId))).limit(1);
      if (existing) return { status: "duplicate" as const };

      let userMessage: { id: string };
      let history: Array<{ role: string; content: string }>;
      let editState: { targetId: string; snapshotIds: string[] } | undefined;

      if (parsed.data.editMessageId) {
        const [target] = await tx.select({ id: messages.id, role: messages.role, createdAt: messages.createdAt })
          .from(messages)
          .where(and(
            eq(messages.id, parsed.data.editMessageId),
            eq(messages.conversationId, conversation.id),
            eq(messages.userId, user.id),
          ))
          .limit(1);
        if (!target || target.role !== "user") return { status: "not_found" as const };
        const afterTarget = or(
          gt(messages.createdAt, target.createdAt),
          and(eq(messages.createdAt, target.createdAt), gt(messages.id, target.id)),
        );
        const [laterUser] = await tx.select({ id: messages.id }).from(messages).where(and(
          eq(messages.conversationId, conversation.id),
          eq(messages.userId, user.id),
          eq(messages.role, "user"),
          afterTarget,
        )).limit(1);
        if (laterUser) return { status: "not_latest" as const };

        // Keep the original turn durable while the replacement is generated.
        // Snapshot IDs let the final transaction reject concurrent conversation changes.
        const snapshot = await tx.select({ id: messages.id })
          .from(messages)
          .where(and(eq(messages.conversationId, conversation.id), eq(messages.userId, user.id)))
          .orderBy(asc(messages.createdAt), asc(messages.id));
        const targetIndex = snapshot.findIndex((item) => item.id === target.id);
        if (targetIndex < 0) return { status: "not_found" as const };

        const beforeTarget = or(
          lt(messages.createdAt, target.createdAt),
          and(eq(messages.createdAt, target.createdAt), lt(messages.id, target.id)),
        );
        const previousHistory = await tx.select({ role: messages.role, content: messages.content })
          .from(messages)
          .where(and(eq(messages.conversationId, conversation.id), eq(messages.userId, user.id), beforeTarget))
          .orderBy(desc(messages.createdAt), desc(messages.id))
          .limit(39);
        previousHistory.reverse();
        history = [...previousHistory, { role: "user", content: storedMessage }];
        userMessage = { id: parsed.data.requestId };
        editState = { targetId: target.id, snapshotIds: snapshot.map((item) => item.id) };
      } else {
        const [prior] = await tx.select({ id: messages.id }).from(messages)
          .where(and(eq(messages.conversationId, conversation.id), eq(messages.userId, user.id))).orderBy(desc(messages.createdAt), desc(messages.id)).limit(1);
        const [createdUserMessage] = await tx.insert(messages).values({
          conversationId: conversation.id, userId: user.id, role: "user", content: storedMessage,
          status: "complete", requestId: parsed.data.requestId,
        }).returning({ id: messages.id });
        userMessage = createdUserMessage;

        const title = !prior && conversation.title === "New conversation"
          ? parsed.data.message.slice(0, 72)
          : conversation.title;
        await tx.update(conversations).set({ title, updatedAt: new Date() })
          .where(and(eq(conversations.id, conversation.id), eq(conversations.userId, user.id)));

        history = await tx.select({ role: messages.role, content: messages.content })
          .from(messages).where(and(eq(messages.conversationId, conversation.id), eq(messages.userId, user.id)))
          .orderBy(desc(messages.createdAt)).limit(40);
        history.reverse();
      }
      return { status: "ok" as const, conversation, userMessage, history, ...(editState ? { editState } : {}) };
    });
  } catch {
    return NextResponse.json({ error: "Conversation service is temporarily unavailable." }, { status: 503 });
  }

  if (setup.status === "not_found") return NextResponse.json({ error: "Conversation or message not found." }, { status: 404 });
  if (setup.status === "not_latest") return NextResponse.json({ error: "Only the latest user message can be edited. Earlier turns are preserved." }, { status: 409 });
  if (setup.status === "duplicate") return NextResponse.json({ error: "This request was already submitted. Refresh the conversation before sending another message." }, { status: 409 });
  const { conversation, userMessage, history } = setup;
  const userContext = await withUserTransaction(user.id, async (tx) => {
    const savedMemories = await tx.select({ content: memories.content }).from(memories)
      .where(and(eq(memories.userId, user.id), eq(memories.enabled, true)))
      .orderBy(desc(memories.updatedAt)).limit(20);
    const savedProjects = await tx.select({ name: projects.name }).from(projects)
      .where(eq(projects.userId, user.id)).orderBy(desc(projects.updatedAt)).limit(20);
    const connectorRows = await tx.select({ providerId: accounts.providerId }).from(accounts)
      .where(eq(accounts.userId, user.id));
    let activeProject: { name: string; instructions: string } | undefined;
    if (parsed.data.projectId) {
      const [project] = await tx.select({ name: projects.name, instructions: projects.instructions }).from(projects)
        .where(and(eq(projects.id, parsed.data.projectId), eq(projects.userId, user.id))).limit(1);
      if (project) activeProject = project;
    }
    return {
      memories: savedMemories.map((item) => item.content),
      projects: savedProjects.map((item) => item.name),
      connectors: connectorGrounding(connectorRows.map((row) => row.providerId)),
      ...(activeProject ? { activeProject } : {}),
    };
  }).catch(() => ({
    memories: [] as string[],
    projects: [] as string[],
    connectors: connectorGrounding(null),
  }));
  const providerMessages: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = buildProviderMessages(parsed.data.mode, history, 96_000, { userName: user.name ?? undefined, ownerProfile: /bolaji/i.test(user.name ?? "") || ["bakande11@gmail.com", "bolajiakande98@gmail.com"].includes((user.email ?? "").toLowerCase()), ...userContext, connectorFocus: parsed.data.connectorFocus, researchContext });

  const abortController = new AbortController();
  const unlinkRequestAbort = linkAbortSignal(request.signal, abortController);
  const requestStartedAt = Date.now();
  // Auto routes to the fastest configured provider first (the free
  // reasoning route measured over 24s in production), explicit picks
  // go first, and the rest stay as fallback.
  const candidates = chatCandidates;
  let lastError: unknown = null;
  let opened: AsyncIterable<OpenAI.Chat.Completions.ChatCompletionChunk> | null = null;
  // Every attempt is logged and surfaced in meta/done: a provider
  // failing silently behind fallback hid a 51s turn on 25 Dec 2026.
  const attempts: ProviderAttemptLog[] = [];
  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const attemptStartedAt = Date.now();
    try {
      const result = await openWithFirstToken(
        (signal) => candidate.client.chat.completions.create({
          model: candidate.model,
          messages: providerMessages,
          stream: true,
          ...(candidate.provider === "gemini" ? {} : { stream_options: { include_usage: true } }),
          max_tokens: parsed.data.mode === "code" ? Math.min(env.SAMURA_CODE_MAX_OUTPUT_TOKENS, 6000) : env.SAMURA_MAX_OUTPUT_TOKENS,
          // Provider reasoning caps (Gemini reasoning_effort low,
          // OpenRouter reasoning low) must reach the streaming call;
          // before this they only applied to non-streaming paths.
          ...(candidate.extraBody ?? {}),
        } as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming, { signal }),
        firstTokenBudgetMs(index, candidates.length, Boolean(parsed.data.modelId && parsed.data.modelId !== "auto")),
        abortController.signal,
      );
      opened = result.stream;
      ai = candidate;
      attempts.push({ provider: candidate.provider, model: candidate.model, outcome: "answered", elapsedMs: Date.now() - attemptStartedAt });
      break;
    } catch (error) {
      lastError = error;
      const outcome = describeAttemptError(error);
      attempts.push({ provider: candidate.provider, model: candidate.model, outcome, elapsedMs: Date.now() - attemptStartedAt });
      console.warn("[SAMURA] chat provider attempt failed", candidate.provider, candidate.model, outcome);
      if (abortController.signal.aborted) break;
    }
  }
  if (!opened) {
    const error = lastError;
    unlinkRequestAbort();
    const message = error instanceof OpenAI.APIError && error.status === 429
      ? "The AI provider is busy or the configured quota is exhausted. Please try again later."
      : "SAMURA could not reach the selected AI provider. Check that the model server is running and reachable, then try again.";
    await withUserTransaction(user.id, async (tx) => {
      await tx.insert(usageRecords).values({
        userId: user.id, conversationId: conversation.id, provider: ai.provider,
        model: ai.model, status: abortController.signal.aborted ? "cancelled" : "failed",
      });
      if (!setup.editState) {
        await tx.update(messages).set({ status: "failed" })
          .where(and(eq(messages.id, userMessage.id), eq(messages.userId, user.id)));
      }
    }).catch(() => undefined);
    return NextResponse.json({ error: message, persisted: !setup.editState }, { status: error instanceof OpenAI.APIError && error.status === 429 ? 429 : 502 });
  }
  const stream = opened;

  const encoder = new TextEncoder();
  let fullText = "";
  let firstTokenMs: number | null = null;
  let inputTokens: number | null = null;
  let outputTokens: number | null = null;
  const responseStream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let outcome = "complete";
      const emit = (payload: Record<string, unknown>) => controller.enqueue(encoder.encode("data: " + JSON.stringify(payload) + "\n\n"));
      emit({ type: "meta", provider: ai.provider, model: ai.model, elapsedMs: Date.now() - requestStartedAt, attempts });
      if (!setup.editState) emit({ type: "user_message", id: userMessage.id });
      let heartbeat: ReturnType<typeof setInterval> | undefined;
      try {
        // Complete-output engine: if the provider stops at the output
        // limit or mid code fence, continue the same answer seamlessly
        // instead of handing back a truncated dump.
        let currentStream = stream;
        let round = 0;
        const startedAt = Date.now();
        // Heartbeat keeps long free provider rounds from looking like a
        // dead connection, and the deadline stops continuation rounds
        // gracefully with partial saved instead of a network error when
        // the platform limit would kill the stream mid answer.
        heartbeat = setInterval(() => {
          try { emit({ type: "heartbeat", elapsedMs: Date.now() - requestStartedAt }); } catch { /* client gone */ }
        }, 15_000);
        for (;;) {
          let finishReason: string | null = null;
          for await (const part of currentStream) {
            if (part.usage) { inputTokens = (inputTokens ?? 0) + part.usage.prompt_tokens; outputTokens = (outputTokens ?? 0) + part.usage.completion_tokens; }
            const choice = part.choices[0];
            if (choice?.finish_reason) finishReason = choice.finish_reason;
            const text = choice?.delta?.content;
            if (typeof text === "string" && text.length) {
              if (firstTokenMs === null) firstTokenMs = Date.now() - requestStartedAt;
              fullText += text;
              emit({ type: "delta", text });
            }
          }
          if (abortController.signal.aborted) break;
          if (!needsContinuation(finishReason, fullText)) break;
          if (round >= env.SAMURA_MAX_CONTINUATION_ROUNDS || Date.now() - startedAt > 240_000) {
            outcome = "partial";
            break;
          }
          round += 1;
          emit({ type: "continuation", round });
          currentStream = await ai.client.chat.completions.create({
            model: ai.model,
            messages: [...providerMessages, ...continuationMessages(fullText)],
            stream: true,
            ...(ai.provider === "gemini" ? {} : { stream_options: { include_usage: true } }),
            max_tokens: parsed.data.mode === "code" ? Math.min(env.SAMURA_CODE_MAX_OUTPUT_TOKENS, 4000) : env.SAMURA_MAX_OUTPUT_TOKENS,
            ...(ai.extraBody ?? {}),
          } as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming, { signal: abortController.signal });
        }
        if (!fullText.trim()) outcome = "empty";
      } catch {
        outcome = abortController.signal.aborted ? "cancelled" : "failed";
      } finally {
        if (heartbeat) clearInterval(heartbeat);
        const responseSaved = await withUserTransaction(user.id, async (tx) => {
          let saved = false;
          let savedUserMessageId: string | undefined;
          const [lockedConversation] = await tx.select({ id: conversations.id })
            .from(conversations)
            .where(and(eq(conversations.id, conversation.id), eq(conversations.userId, user.id)))
            .limit(1)
            .for("update");
          if (lockedConversation && fullText.trim()) {
            if (setup.editState) {
              if (outcome === "complete" && !abortController.signal.aborted) {
                const current = await tx.select({ id: messages.id })
                  .from(messages)
                  .where(and(eq(messages.conversationId, conversation.id), eq(messages.userId, user.id)))
                  .orderBy(asc(messages.createdAt), asc(messages.id));
                const unchanged = current.length === setup.editState.snapshotIds.length
                  && current.every((item, index) => item.id === setup.editState?.snapshotIds[index]);
                const targetIndex = setup.editState.snapshotIds.indexOf(setup.editState.targetId);
                if (unchanged && targetIndex >= 0) {
                  const removeIds = setup.editState.snapshotIds.slice(targetIndex);
                  await tx.delete(messages).where(and(
                    eq(messages.conversationId, conversation.id),
                    eq(messages.userId, user.id),
                    inArray(messages.id, removeIds),
                  ));
                  const [replacementUser] = await tx.insert(messages).values({
                    id: userMessage.id,
                    conversationId: conversation.id,
                    userId: user.id,
                    role: "user",
                    content: storedMessage,
                    status: "complete",
                    requestId: parsed.data.requestId,
                  }).returning({ id: messages.id });
                  if (replacementUser) {
                    await tx.insert(messages).values({
                      conversationId: conversation.id, userId: user.id, role: "assistant",
                      content: fullText, status: "complete",
                      model: ai.model, provider: ai.provider,
                      elapsedMs: Date.now() - requestStartedAt, firstTokenMs,
                    });
                    await tx.update(conversations).set({ updatedAt: new Date() })
                      .where(and(eq(conversations.id, conversation.id), eq(conversations.userId, user.id)));
                    saved = true;
                    savedUserMessageId = replacementUser.id;
                  }
                }
              }
            } else {
              const [newestMessage] = await tx.select({ id: messages.id })
                .from(messages)
                .where(and(eq(messages.conversationId, conversation.id), eq(messages.userId, user.id)))
                .orderBy(desc(messages.createdAt), desc(messages.id))
                .limit(1);
              if (newestMessage?.id === userMessage.id) {
                await tx.insert(messages).values({
                  conversationId: conversation.id, userId: user.id, role: "assistant",
                  content: fullText, status: outcome === "complete" ? "complete" : "partial",
                  model: ai.model, provider: ai.provider,
                  elapsedMs: Date.now() - requestStartedAt, firstTokenMs,
                });
                saved = true;
              }
            }
          }
          await tx.insert(usageRecords).values({
            userId: user.id, conversationId: conversation.id, provider: ai.provider,
            model: ai.model, inputTokens, outputTokens, status: outcome,
            metadata: { attempts, elapsedMs: Date.now() - requestStartedAt, firstTokenMs },
          });
          return { saved, userMessageId: savedUserMessageId };
        }).catch(() => ({ saved: false, userMessageId: undefined }));
        unlinkRequestAbort();
        if (setup.editState && responseSaved.saved && responseSaved.userMessageId) {
          emit({ type: "user_message", id: responseSaved.userMessageId });
        }
        const responseUnsaved = Boolean(fullText.trim()) && !responseSaved.saved;
        try {
          if (responseUnsaved) emit({ type: "done", status: "unsaved" });
          else if (outcome === "failed") emit({ type: "error", message: setup.editState ? "The edit failed. Your previous messages were preserved." : "Generation stopped unexpectedly. Refresh the conversation to see any saved partial response." });
          else emit({ type: "done", status: outcome, elapsedMs: Date.now() - requestStartedAt, firstTokenMs, model: ai.model, provider: ai.provider, attempts });
          controller.close();
        } catch { /* client cancelled the stream */ }
      }
    },
    cancel() {
      abortController.abort();
    },
  });

  return new Response(responseStream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

