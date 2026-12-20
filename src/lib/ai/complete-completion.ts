import type OpenAI from "openai";
import { continuationMessages, needsContinuation } from "./complete-output";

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
}): Promise<{ text: string; finishReason: string | null; rounds: number }> {
  let text = "";
  let finishReason: string | null = null;
  let rounds = 0;
  let messages = input.messages;
  for (;;) {
    const completion = await input.client.chat.completions.create(
      {
        model: input.model,
        messages,
        ...(input.temperature === undefined ? {} : { temperature: input.temperature }),
        max_tokens: input.maxTokens,
      },
      {
        ...(input.signal ? { signal: input.signal } : {}),
        ...(input.timeoutMs ? { timeout: input.timeoutMs } : {}),
      },
    );
    const choice = completion.choices[0];
    text += choice?.message?.content ?? "";
    finishReason = choice?.finish_reason ?? null;
    if (input.signal?.aborted) break;
    if (rounds >= input.maxRounds) break;
    if (!needsContinuation(finishReason, text)) break;
    rounds += 1;
    messages = [...input.messages, ...continuationMessages(text)];
  }
  return { text, finishReason, rounds };
}
