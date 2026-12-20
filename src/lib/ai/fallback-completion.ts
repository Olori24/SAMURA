import type OpenAI from "openai";
import { completeCompletion } from "./complete-completion";

export interface ProviderCandidate {
  client: OpenAI;
  provider: string;
  model: string;
}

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
  const steps = [maxTokens, 4000, 2000].filter((n) => n <= maxTokens && n > 0);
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
        const completion = await completeCompletion({
          client: candidate.client,
          model: candidate.model,
          messages: input.messages,
          maxTokens: budget,
          maxRounds: input.maxRounds,
          temperature: input.temperature,
          timeoutMs: Math.min(input.timeoutMs, remaining),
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
