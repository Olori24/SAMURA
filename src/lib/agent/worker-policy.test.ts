import { describe, expect, it } from "vitest";
import { claimDecision } from "./worker-policy";
import { approvalDecision, gatedCategoriesForGoal, isExecutableWrite } from "./approval-gate";

const T0 = new Date("2026-12-20T22:00:00Z");
const base = {
  attempt: 1,
  heartbeatAt: T0.toISOString(),
  nextRetryAt: null as string | null,
};

describe("background worker claim policy", () => {
  it("claims queued runs at the same attempt without the owner present", () => {
    expect(claimDecision({ ...base, state: "queued" }, T0))
      .toEqual({ claimable: true, attempt: 1, recovery: false });
  });

  it("never double claims a fresh active run, so racing workers are idempotent", () => {
    for (const state of ["planning", "executing", "verifying", "correcting"] as const) {
      expect(claimDecision({ ...base, state }, new Date(T0.getTime() + 60_000)).claimable)
        .toBe(false);
    }
  });

  it("recovers stale active runs as the next attempt", () => {
    expect(claimDecision({ ...base, state: "executing" }, new Date(T0.getTime() + 11 * 60_000)))
      .toEqual({ claimable: true, attempt: 2, recovery: true });
  });

  it("retries blocked and failed runs only after backoff, capped at 3 attempts", () => {
    const failed = {
      ...base, state: "failed" as const,
      nextRetryAt: new Date(T0.getTime() + 60_000).toISOString(),
    };
    expect(claimDecision(failed, new Date(T0.getTime() + 30_000)).claimable).toBe(false);
    expect(claimDecision(failed, new Date(T0.getTime() + 61_000)))
      .toEqual({ claimable: true, attempt: 2, recovery: false });
    expect(claimDecision({ ...failed, attempt: 3, nextRetryAt: null }, T0).claimable).toBe(false);
    expect(claimDecision({ ...base, state: "blocked", attempt: 3 }, T0).claimable).toBe(false);
  });

  it("never claims delivered or needs approval runs", () => {
    expect(claimDecision({ ...base, state: "delivered" }, T0).claimable).toBe(false);
    expect(claimDecision({ ...base, state: "needs_approval" }, T0).claimable).toBe(false);
  });
});

describe("approval gates", () => {
  it("lets pure research goals deliver without approval", () => {
    expect(approvalDecision({ goal: "Research the market and summarise sources", proposedWrite: null }))
      .toEqual({ gated: false });
  });

  it("gates every proposed write", () => {
    const decision = approvalDecision({
      goal: "Remember this preference",
      proposedWrite: { type: "save_memory", content: "Prefers concise answers" },
    });
    expect(decision.gated).toBe(true);
  });

  it("gates publish, deploy, delete, spend and external contact even with no proposed write", () => {
    expect(gatedCategoriesForGoal("Publish this announcement")).toContain("publish");
    expect(gatedCategoriesForGoal("Deploy the new build to production")).toContain("deploy");
    expect(gatedCategoriesForGoal("Delete the old records")).toContain("delete");
    expect(gatedCategoriesForGoal("Pay the supplier invoice")).toContain("spend");
    expect(gatedCategoriesForGoal("Send an email to the client")).toContain("external_communication");
    for (const goal of [
      "Publish this announcement",
      "Deploy the new build",
      "Delete the old records",
      "Buy the domain",
      "Email them the report",
    ]) {
      expect(approvalDecision({ goal, proposedWrite: null }).gated).toBe(true);
    }
  });

  it("only the four known write types are executable after owner approval", () => {
    expect(isExecutableWrite({ type: "save_document" })).toBe(true);
    expect(isExecutableWrite({ type: "publish_post" })).toBe(false);
    expect(isExecutableWrite({ type: "deploy" })).toBe(false);
    expect(isExecutableWrite(null)).toBe(false);
  });
});
