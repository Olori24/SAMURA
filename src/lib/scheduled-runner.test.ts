import { describe, expect, it, vi } from "vitest";

// scheduled-runner imports server-only modules; stub them for pure-helper tests.
vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ getDb: () => { throw new Error("not in unit test"); } }));
vi.mock("@/db/user-transaction", () => ({ withUserTransaction: async () => { throw new Error("not in unit test"); } }));
vi.mock("@/lib/env", () => ({ getServerEnv: () => ({}) }));
vi.mock("@/lib/ai/provider", () => ({ createAIClient: () => { throw new Error("not in unit test"); } }));
vi.mock("@/lib/research/gemini-grounded", () => ({ geminiGroundedSearch: async () => { throw new Error("not in unit test"); } }));

import { advanceNextRun, isCronAuthorized, isDue } from "./scheduled-runner";

describe("advanceNextRun", () => {
  it("skips every missed interval so a late runner runs once", () => {
    const now = new Date("2026-12-15T12:00:00Z");
    expect(advanceNextRun(new Date("2026-12-15T08:00:00Z"), 60, now).toISOString())
      .toBe("2026-12-15T13:00:00.000Z");
  });
  it("keeps a future next run unchanged", () => {
    const now = new Date("2026-12-15T12:00:00Z");
    expect(advanceNextRun(new Date("2026-12-16T12:00:00Z"), 1440, now).toISOString())
      .toBe("2026-12-16T12:00:00.000Z");
  });
});

describe("isDue", () => {
  it("requires enabled and past nextRunAt", () => {
    const now = new Date("2026-12-15T12:00:00Z");
    expect(isDue({ enabled: true, nextRunAt: new Date("2026-12-15T11:59:00Z") }, now)).toBe(true);
    expect(isDue({ enabled: false, nextRunAt: new Date("2026-12-15T11:59:00Z") }, now)).toBe(false);
    expect(isDue({ enabled: true, nextRunAt: new Date("2026-12-15T12:01:00Z") }, now)).toBe(false);
  });
});

describe("isCronAuthorized", () => {
  it("accepts only the exact bearer secret", () => {
    expect(isCronAuthorized("Bearer a-very-long-cron-secret", "a-very-long-cron-secret")).toBe(true);
    expect(isCronAuthorized("Bearer wrong-secret-value-here", "a-very-long-cron-secret")).toBe(false);
    expect(isCronAuthorized(null, "a-very-long-cron-secret")).toBe(false);
    expect(isCronAuthorized("Bearer short", "short")).toBe(false);
    expect(isCronAuthorized("Bearer a-very-long-cron-secret", undefined)).toBe(false);
  });
});
