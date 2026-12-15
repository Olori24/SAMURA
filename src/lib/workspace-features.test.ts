import { describe, expect, it } from "vitest";
import { conversationMarkdown, createShareToken, forkTitle, hashShareToken, isShareActive, nextRun } from "./workspace-features";

describe("workspace features", () => {
  it("hashes share tokens and never stores the raw token as the hash", () => {
    const { token, tokenHash } = createShareToken();
    expect(token.length).toBeGreaterThan(40);
    expect(tokenHash).toBe(hashShareToken(token));
    expect(tokenHash).not.toContain(token);
    expect(tokenHash).toHaveLength(64);
  });
  it("treats revoked and expired shares as inactive", () => {
    const now = new Date("2026-12-15T00:00:00Z");
    expect(isShareActive({ revokedAt: null, expiresAt: null }, now)).toBe(true);
    expect(isShareActive({ revokedAt: now, expiresAt: null }, now)).toBe(false);
    expect(isShareActive({ revokedAt: null, expiresAt: new Date(now.getTime() - 1) }, now)).toBe(false);
  });
  it("computes bounded next runs", () => {
    const from = new Date("2026-12-15T00:00:00Z");
    expect(nextRun(from, 60).toISOString()).toBe("2026-12-15T01:00:00.000Z");
    expect(() => nextRun(from, 14)).toThrow();
    expect(() => nextRun(from, 43201)).toThrow();
  });
  it("exports markdown and fork titles", () => {
    expect(conversationMarkdown("Plan", [{ role: "user", content: "Hello", createdAt: new Date("2026-12-15T00:00:00Z") }])).toContain("# Plan");
    expect(forkTitle("Plan")).toBe("Plan (fork)");
    expect(forkTitle("Plan (fork)")).toBe("Plan (fork)");
  });
});
