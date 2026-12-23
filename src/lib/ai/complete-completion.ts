import type OpenAI from "openai";
import { continuationMessages, hasUnclosedCodeFence as hasUnclosed, needsContinuation } from "./complete-output";

/**
 * Non-streaming complete completion: keeps asking the model to continue
 * exactly where it stopped until the answer is genuinely finished, the
 * round budget runs out, or the caller aborts. Used by regeneration,
 * agent synthesis, document drafting, research and scheduled tasks so
 * no surface returns a truncated dump.
 */
export async function completeCompletion(input: {
  client: OpenAI;
  model: string;
  messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[];
  maxTokens: number;
  maxRounds: number;
  temperature?: number;
  signal?: AbortSignal;
  timeoutMs?: number;
  /** Epoch ms after which no new provider request may start. */
  deadlineAt?: number;
  extraBody?: Record<string, unknown>;
  /**
   * Build completeness hook: files still missing from the text so
   * far. When it returns any, the model is asked to deliver exactly
   * those, even if it stopped cleanly. This is how a manifest that
   * promised 13 files cannot end after delivering 3.
   */
  missingFiles?: (text: string) => string[];
}): Promise<{ text: string; finishReason: string | null; rounds: number }> {
  let text = "";
  let finishReason: string | null = null;
  let rounds = 0;
  let emptyRetries = 0;
  let messages = input.messages;
  for (;;) {
    const remainingMs = input.deadlineAt === undefined ? undefined : input.deadlineAt - Date.now();
    if (remainingMs !== undefined && remainingMs <= 0) {
      // Preserve partial files already delivered instead of throwing
      // them away: the caller verifier can append what is missing.
      if (text.trim()) break;
      throw new Error("Provider request timed out before any content was produced.");
    }
    const requestTimeoutMs = remainingMs === undefined
      ? input.timeoutMs
      : Math.min(input.timeoutMs ?? remainingMs, remainingMs);
    const completion = await input.client.chat.completions.create(
      {
        model: input.model,
        messages,
        ...(input.temperature === undefined ? {} : { temperature: input.temperature }),
        // Continuation rounds deliver one file per step, so cap them
        // small enough for that file to finish and close its fence.
        max_tokens: rounds > 0 ? Math.min(input.maxTokens, 4000) : input.maxTokens,
        ...(input.extraBody ?? {}),
      } as OpenAI.Chat.Completions.ChatCompletionCreateParamsNonStreaming,
      {
        ...(input.signal ? { signal: input.signal } : {}),
        ...(requestTimeoutMs ? { timeout: requestTimeoutMs } : {}),
      },
    );
    const choice = completion.choices[0];
    text += choice?.message?.content ?? "";
    finishReason = choice?.finish_reason ?? null;
    if (input.signal?.aborted) break;
    // Empty content with finish length means a reasoning model spent
    // the whole budget thinking and emitted nothing (OpenRouter free
    // did exactly this). Continuation cannot resume an empty answer,
    // so retry with an explicit emit now instruction instead of
    // returning empty to the caller.
    if (!text.trim() && finishReason === "length" && emptyRetries < 2) {
      emptyRetries += 1;
      messages = [
        ...input.messages,
        {
          role: "user" as const,
          content:
            "Your previous response was empty. Output the answer content now, starting immediately with the content itself. No planning and no reasoning preamble. Write a small chunk of real content, at most about 900 tokens, then stop. You will be asked to continue chunk by chunk until complete.",
        },
      ];
      continue;
    }
    if (rounds >= input.maxRounds) break;
    const missing = text.trim() && !hasUnclosed(text) ? input.missingFiles?.(text) ?? [] : [];
    if (!needsContinuation(finishReason, text) && missing.length === 0) break;
    rounds += 1;
    messages = [...input.messages, ...continuationMessages(text, missing.length ? missing : undefined)];
  }
  return { text, finishReason, rounds };
}
