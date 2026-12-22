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
export function isFreeRoute(candidate: Pick<ProviderCandidate, "provider" | "model">): boolean {
  return candidate.provider === "openrouter"
    && (candidate.model === "openrouter/free" || candidate.model.endsWith(":free"));
}

export function tokenBudgets(maxTokens: number, freeRoute = false): number[] {
  // Signed in rerun evidence: openrouter/free timed out at 8000 and
  // again at 4000, consuming the whole synthesis deadline before the
  // chunked budgets were ever tried, so no files were produced. A
  // free route therefore starts chunked and never asks for a large
  // single response. Continuation rounds assemble the full answer.
  const steps = (freeRoute ? [2000, 1200] : [maxTokens, 4000, 2000, 1200])
    .filter((n) => n <= maxTokens && n > 0);
  return steps.length ? [...new Set(steps)] : [maxTokens];
}

/**
 * Per request timeout cap. One hung request must never consume the
 * whole synthesis deadline: smaller chunks get shorter caps so a
 * timeout still leaves time to retry smaller or fall through.
 */
export function attemptTimeoutMs(input: { budget: number; freeRoute: boolean; requestedMs: number }): number {
  const cap = input.freeRoute
    ? (input.budget <= 1200 ? 35_000 : 45_000)
    : input.budget <= 2000 ? 60_000
    : input.budget <= 4000 ? 90_000
    : input.requestedMs;
  return Math.min(input.requestedMs, cap);
}

export function isTimeoutError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /timed? ?out|timeout|aborted|deadline/i.test(message);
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
  const deadlineAt = startedAt + deadlineMs;
  const plan = input.candidates.flatMap((candidate) =>
    tokenBudgets(input.maxTokens, isFreeRoute(candidate)).map((budget) => ({ candidate, budget })));
  for (let planIndex = 0; planIndex < plan.length; planIndex++) {
    const { candidate, budget } = plan[planIndex];
    const freeRoute = isFreeRoute(candidate);
    // A timeout at the smallest chunk retries that chunk once, while
    // time remains, instead of failing the run with no files.
    const maxTries = budget === Math.min(...tokenBudgets(input.maxTokens, freeRoute)) ? 2 : 1;
    for (let attemptTry = 0; attemptTry < maxTries; attemptTry++) {
      const remaining = deadlineAt - Date.now();
      if (remaining < 10_000) {
        attempts.push({ provider: candidate.provider, model: candidate.model, maxTokens: budget, outcome: "skipped, synthesis deadline reached" });
        continue;
      }
      // Reserve time for later budgets and providers so the first
      // attempt cannot starve every fallback, but never reserve more
      // than half of what is left.
      const laterAttempts = plan.length - planIndex - 1;
      const reserveMs = Math.min(laterAttempts * 25_000, Math.floor(remaining / 2));
      const attemptDeadlineAt = Date.now() + Math.max(15_000, remaining - reserveMs);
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
          // same total length: 1200 tokens across 12 responses still
          // delivers a complete small app, file by file.
          maxRounds: chunked ? Math.max(input.maxRounds, 12) : input.maxRounds,
          extraBody: candidate.extraBody,
          temperature: input.temperature,
          timeoutMs: attemptTimeoutMs({ budget, freeRoute, requestedMs: input.timeoutMs }),
          deadlineAt: attemptDeadlineAt,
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
        break;
      } catch (error) {
        const timedOut = isTimeoutError(error);
        attempts.push({
          provider: candidate.provider, model: candidate.model, maxTokens: budget,
          outcome: describeProviderError(error) + (timedOut && attemptTry + 1 < maxTries ? ", retrying smallest chunk" : ""),
        });
        if (!timedOut) break;
      }
    }
  }
  const summary = attempts.map((a) => a.provider + "/" + a.model + " at " + a.maxTokens + " tokens: " + a.outcome).join("; ");
  throw new Error("Every configured AI provider failed to answer. " + summary);
}
