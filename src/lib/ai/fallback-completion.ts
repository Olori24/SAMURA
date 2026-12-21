import type OpenAI from "openai";
import { completeCompletion } from "./complete-completion";

export interface ProviderCandidate {
  client: OpenAI;
  provider: string;
  model: string;
  /** Provider specific request fields, for example OpenRouter reasoning caps. */
  extraBody?: Record<string, unknown>;
}

/** At or below this budget the answer is produced in small chunks. */
export const CHUNK_BUDGET = 2000;

export const CHUNK_INSTRUCTION =
  "Output in small chunks. Begin immediately with the answer content itself: no planning, no reasoning preamble, no restating the task. Write at most about 900 tokens in this response, then stop, even mid file. You will be asked to continue exactly where you stopped, chunk by chunk, until the answer is complete. Every chunk must contain real answer content.";

export interface ProviderAttempt {
  provider: string;
  model: string;
  maxTokens: number;
  outcome: string;
}

/**
 * Token budgets tried per provider, largest first. A free or small
 * model can reject or silently empty out on a very large max_tokens
 * request, so the budget steps down before the provider is given up
 * on. Continuation rounds still let a smaller budget finish a long
 * answer file by file.
 */
export function tokenBudgets(maxTokens: number): number[] {
  const steps = [maxTokens, 4000, 2000, 1200].filter((n) => n <= maxTokens && n > 0);
  return [...new Set(steps)];
}

/** Short, secret free description of a provider failure for checkpoints. */
export function describeProviderError(error: unknown): string {
  const status = (error as { status?: number })?.status;
  const message = error instanceof Error ? error.message : "provider request failed";
  const clean = message.replace(/\s+/g, " ").slice(0, 160);
  return (status ? "HTTP " + status + ": " : "") + clean;
}

/**
 * Complete a completion across every configured provider. An empty
 * answer counts as a failure, not a result: run 92fb1cd9 failed with
 * "Synthesis produced no answer" after two silent attempts on one
 * provider at one huge token budget. Now each provider is tried at
 * stepping down budgets, every attempt is recorded for the run
 * checkpoint, and only a non empty answer returns. The whole walk is
 * bounded by deadlineMs so it cannot outlive the worker function.
 */
export async function completeWithFallback(input: {
  candidates: ProviderCandidate[];
  messages: OpenAI.Chat.Completions.ChatCompletionMessageParam[];
  maxTokens: number;
  maxRounds: number;
  temperature?: number;
  timeoutMs: number;
  deadlineMs?: number;
  missingFiles?: (text: string) => string[];
}): Promise<{ text: string; provider: string; model: string; attempts: ProviderAttempt[] }> {
  const attempts: ProviderAttempt[] = [];
  const startedAt = Date.now();
  const deadlineMs = input.deadlineMs ?? 240_000;
  for (const candidate of input.candidates) {
    for (const budget of tokenBudgets(input.maxTokens)) {
      const remaining = deadlineMs - (Date.now() - startedAt);
      if (remaining < 10_000) {
        attempts.push({ provider: candidate.provider, model: candidate.model, maxTokens: budget, outcome: "skipped, synthesis deadline reached" });
        continue;
      }
      try {
        const chunked = budget <= CHUNK_BUDGET;
        const completion = await completeCompletion({
          client: candidate.client,
          model: candidate.model,
          messages: chunked
            ? [...input.messages, { role: "user" as const, content: CHUNK_INSTRUCTION }]
            : input.messages,
          maxTokens: budget,
          // Small chunks need more continuation rounds to reach the
          // same total length: 1200 tokens across 9 responses still
          // delivers a complete small app, file by file.
          maxRounds: chunked ? Math.max(input.maxRounds, 8) : input.maxRounds,
          extraBody: candidate.extraBody,
          temperature: input.temperature,
          timeoutMs: Math.min(input.timeoutMs, remaining),
          missingFiles: input.missingFiles,
        });
        const text = completion.text.trim();
        if (text) {
          attempts.push({ provider: candidate.provider, model: candidate.model, maxTokens: budget, outcome: "answered" });
          return { text, provider: candidate.provider, model: candidate.model, attempts };
        }
        attempts.push({
          provider: candidate.provider, model: candidate.model, maxTokens: budget,
          outcome: "empty answer" + (completion.finishReason ? " (finish: " + completion.finishReason + ")" : ""),
        });
      } catch (error) {
        attempts.push({ provider: candidate.provider, model: candidate.model, maxTokens: budget, outcome: describeProviderError(error) });
      }
    }
  }
  const summary = attempts.map((a) => a.provider + "/" + a.model + " at " + a.maxTokens + " tokens: " + a.outcome).join("; ");
  throw new Error("Every configured AI provider failed to answer. " + summary);
}
