import { describe, expect, it } from "vitest";
import type OpenAI from "openai";
import { completeWithFallback, tokenBudgets, type ProviderCandidate } from "./fallback-completion";

function fakeClient(handler: (maxTokens: number) => { content: string; finish?: string } | Error): OpenAI {
  return {
    chat: {
      completions: {
        create: async (request: { max_tokens: number }) => {
          const result = handler(request.max_tokens);
          if (result instanceof Error) throw result;
          return { choices: [{ message: { content: result.content }, finish_reason: result.finish ?? "stop" }] };
        },
      },
    },
  } as unknown as OpenAI;
}

function candidate(provider: string, client: OpenAI): ProviderCandidate {
  return { client, provider, model: provider + "-model" };
}

const messages = [{ role: "user" as const, content: "Build it" }];

describe("provider fallback completion", () => {
  it("steps token budgets down from the requested maximum", () => {
    expect(tokenBudgets(8000)).toEqual([8000, 4000, 2000, 1200]);
    expect(tokenBudgets(4000)).toEqual([4000, 2000, 1200]);
    expect(tokenBudgets(1500)).toEqual([1500, 1200]);
  });

  it("falls through an erroring provider and an empty provider to one that answers", async () => {
    const rateLimited = Object.assign(new Error("rate limited"), { status: 429 });
    const result = await completeWithFallback({
      candidates: [
        candidate("openrouter", fakeClient(() => rateLimited)),
        candidate("gemini", fakeClient(() => ({ content: "   ", finish: "length" }))),
        candidate("openai", fakeClient(() => ({ content: "complete files here" }))),
      ],
      messages, maxTokens: 8000, maxRounds: 0, timeoutMs: 1000,
    });
    expect(result.text).toBe("complete files here");
    expect(result.provider).toBe("openai");
    expect(result.attempts[0].outcome).toContain("HTTP 429");
    expect(result.attempts.some((a) => a.outcome.includes("empty answer"))).toBe(true);
    expect(result.attempts[result.attempts.length - 1].outcome).toBe("answered");
  });

  it("retries the same provider at a smaller budget when the large one empties", async () => {
    const result = await completeWithFallback({
      candidates: [candidate("openrouter", fakeClient((maxTokens) =>
        maxTokens > 4000 ? { content: "", finish: "length" } : { content: "files at smaller budget" }))],
      messages, maxTokens: 8000, maxRounds: 0, timeoutMs: 1000,
    });
    expect(result.text).toBe("files at smaller budget");
    expect(result.attempts.map((a) => a.maxTokens)).toEqual([8000, 4000]);
  });

  it("fails honestly with every attempt named when no provider answers", async () => {
    await expect(completeWithFallback({
      candidates: [
        candidate("openrouter", fakeClient(() => new Error("model unavailable"))),
        candidate("gemini", fakeClient(() => ({ content: "" }))),
      ],
      messages, maxTokens: 4000, maxRounds: 0, timeoutMs: 1000,
    })).rejects.toThrow("Every configured AI provider failed to answer");
  });
});

describe("small chunk continuation", () => {
  it("recovers from empty length answers by chunking with an emit now instruction", async () => {
    const seen: string[] = [];
    const client = {
      chat: { completions: { create: async (request: { max_tokens: number; messages: Array<{ content: string }> }) => {
        const last = request.messages[request.messages.length - 1].content;
        seen.push(last);
        // Reasoning model: empty at large budgets, emits chunks once
        // told to output small chunks, then continues to completion.
        if (request.max_tokens > 2000) return { choices: [{ message: { content: "" }, finish_reason: "length" }] };
        if (last.includes("small chunks")) return { choices: [{ message: { content: "```ts:app.ts\nchunk one" }, finish_reason: "length" }] };
        if (last.includes("Continue exactly")) return { choices: [{ message: { content: "\nchunk two\n```\nRun: npm start" }, finish_reason: "stop" }] };
        return { choices: [{ message: { content: "" }, finish_reason: "length" }] };
      } } },
    } as unknown as OpenAI;
    const result = await completeWithFallback({
      candidates: [candidate("openrouter", client)],
      messages, maxTokens: 8000, maxRounds: 4, timeoutMs: 1000,
    });
    expect(result.text).toContain("chunk one");
    expect(result.text).toContain("chunk two");
    expect(result.attempts.map((a) => a.maxTokens)).toEqual([8000, 4000, 2000]);
    expect(seen.some((m) => m.includes("small chunks"))).toBe(true);
  });

  it("retries an empty length answer inside one attempt before giving up", async () => {
    let calls = 0;
    const client = {
      chat: { completions: { create: async () => {
        calls += 1;
        return calls < 3
          ? { choices: [{ message: { content: "" }, finish_reason: "length" }] }
          : { choices: [{ message: { content: "real content at last" }, finish_reason: "stop" }] };
      } } },
    } as unknown as OpenAI;
    const result = await completeWithFallback({
      candidates: [candidate("openrouter", client)],
      messages, maxTokens: 8000, maxRounds: 0, timeoutMs: 1000,
    });
    expect(result.text).toBe("real content at last");
    expect(calls).toBe(3);
  });
});
