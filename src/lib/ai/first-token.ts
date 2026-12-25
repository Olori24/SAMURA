export type ProviderAttemptLog = {
  provider: string;
  model: string;
  outcome: string;
  elapsedMs: number;
};

/** Non-last providers get a short first-token budget so a silent or
 * slow provider never holds the turn hostage; the last provider gets
 * a long budget because there is nothing behind it. An explicit user
 * pick is the exception: silently swapping the chosen model after
 * 12s broke picker trust on 25 Dec 2026, so it gets 45s. */
export function firstTokenBudgetMs(index: number, total: number, explicitPick = false): number {
  if (index >= total - 1) return 90_000;
  // A model the user explicitly picked gets a real chance to answer
  // before fallback swaps it away; Auto keeps the short budget.
  return explicitPick && index === 0 ? 45_000 : 12_000;
}

export function describeAttemptError(error: unknown): string {
  const status = (error as { status?: unknown })?.status;
  const message = error instanceof Error ? error.message : "provider request failed";
  const safe = message
    .replace(/https?:\/\/[^\s"'<>]+/gi, "[redacted-url]")
    .replace(/(api[_-]?key|token|authorization|secret|password)(\s*[:=]\s*)[^\s,;]+/gi, "$1$2[redacted]")
    .slice(0, 200);
  return (typeof status === "number" ? "HTTP " + status + ": " : "") + safe;
}

/**
 * Open a stream and wait for its first content chunk within budget.
 * Chunks seen before content (usage, role deltas) are buffered and
 * replayed, so callers consume one seamless iterable. On timeout or
 * error the attempt is aborted and the error rethrown for fallback.
 */
export async function openWithFirstToken<T extends { choices?: Array<{ delta?: { content?: unknown }; finish_reason?: unknown }> }>(
  open: (signal: AbortSignal) => Promise<AsyncIterable<T>>,
  budgetMs: number,
  parentSignal: AbortSignal,
): Promise<{ stream: AsyncIterable<T>; firstTokenMs: number }> {
  const startedAt = Date.now();
  const controller = new AbortController();
  const onParentAbort = () => controller.abort();
  if (parentSignal.aborted) controller.abort();
  else parentSignal.addEventListener("abort", onParentAbort, { once: true });
  const timer = setTimeout(() => controller.abort(new Error("first token timeout after " + budgetMs + "ms")), budgetMs);
  try {
    const iterable = await open(controller.signal);
    const iterator = iterable[Symbol.asyncIterator]();
    const buffered: T[] = [];
    for (;;) {
      const next = await iterator.next();
      if (next.done) break;
      buffered.push(next.value);
      const content = next.value.choices?.[0]?.delta?.content;
      if (typeof content === "string" && content.length) break;
      if (next.value.choices?.[0]?.finish_reason) break;
    }
    clearTimeout(timer);
    parentSignal.removeEventListener("abort", onParentAbort);
    // Keep parent cancellation working for the rest of the stream.
    if (parentSignal.aborted) controller.abort();
    else parentSignal.addEventListener("abort", () => controller.abort(), { once: true });
    async function* replay(): AsyncGenerator<T> {
      for (const chunk of buffered) yield chunk;
      for (;;) {
        const next = await iterator.next();
        if (next.done) return;
        yield next.value;
      }
    }
    return { stream: replay(), firstTokenMs: Date.now() - startedAt };
  } catch (error) {
    clearTimeout(timer);
    parentSignal.removeEventListener("abort", onParentAbort);
    if (controller.signal.aborted && !parentSignal.aborted) {
      throw new Error("first token timeout after " + budgetMs + "ms");
    }
    throw error;
  }
}
