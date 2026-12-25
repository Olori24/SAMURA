import { describe, expect, it } from "vitest";
import { describeAttemptError, firstTokenBudgetMs, openWithFirstToken } from "./first-token";

const chunk = (content: string) => ({ choices: [{ delta: { content } }] });

describe("first token budget", () => {
  it("gives non-last providers 12s and the last provider 90s", () => {
    expect(firstTokenBudgetMs(0, 2)).toBe(12_000);
    expect(firstTokenBudgetMs(1, 2)).toBe(90_000);
    expect(firstTokenBudgetMs(0, 1)).toBe(90_000);
  });
  it("gives an explicit user pick 45s before fallback swaps it away", () => {
    expect(firstTokenBudgetMs(0, 2, true)).toBe(45_000);
    expect(firstTokenBudgetMs(1, 2, true)).toBe(90_000);
    expect(firstTokenBudgetMs(0, 2, false)).toBe(12_000);
  });
  it("sanitises attempt errors", () => {
    expect(describeAttemptError(Object.assign(new Error("bad key api_key=abc123 https://x.test/?k=1"), { status: 400 })))
      .not.toContain("abc123");
  });
});

describe("openWithFirstToken", () => {
  it("replays buffered chunks then the rest", async () => {
    async function* gen() { yield chunk(""); yield chunk("hi"); yield chunk(" there"); }
    const { stream } = await openWithFirstToken(async () => gen(), 1000, new AbortController().signal);
    const out: string[] = [];
    for await (const c of stream) out.push(String(c.choices[0].delta.content));
    expect(out.join("")).toBe("hi there");
  });
  it("times out a silent provider so fallback can run", async () => {
    async function* gen(signal: AbortSignal) {
      await new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("aborted"))));
      yield chunk("late");
    }
    await expect(openWithFirstToken((signal) => Promise.resolve(gen(signal)), 30, new AbortController().signal))
      .rejects.toThrow("first token timeout");
  });
  it("propagates provider errors immediately", async () => {
    await expect(openWithFirstToken(async () => { throw Object.assign(new Error("model not found"), { status: 404 }); }, 1000, new AbortController().signal))
      .rejects.toThrow("model not found");
  });
});
