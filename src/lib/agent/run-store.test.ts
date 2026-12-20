import { describe, expect, it } from "vitest";
import {
  advanceRun, latestRuns, newRunEnvelope, parseRunEnvelope, resumeDecision, runSummary, watchdogState,
} from "./run-store";

const RUN_ID = "123e4567-e89b-42d3-a456-426614174000";
const T0 = new Date("2026-12-20T21:00:00Z");

describe("durable run store", () => {
  it("creates a queued envelope and round trips through storage parsing", () => {
    const envelope = newRunEnvelope({ runId: RUN_ID, goal: "Research the market", now: T0 });
    expect(envelope.state).toBe("queued");
    expect(parseRunEnvelope(JSON.parse(JSON.stringify(envelope)))?.runId).toBe(RUN_ID);
    expect(parseRunEnvelope({ kind: "something_else" })).toBeNull();
    expect(parseRunEnvelope(null)).toBeNull();
  });

  it("keeps the latest envelope per run, newest run first", () => {
    const first = newRunEnvelope({ runId: RUN_ID, goal: "First goal here", now: T0 });
    const advanced = advanceRun(first, { state: "delivered", detail: "Done", answer: "Result" }, new Date(T0.getTime() + 60_000));
    const second = newRunEnvelope({
      runId: "123e4567-e89b-42d3-a456-426614174001", goal: "Second goal here",
      now: new Date(T0.getTime() + 120_000),
    });
    const runs = latestRuns([advanced, first, second]);
    expect(runs.map((r) => r.goal)).toEqual(["Second goal here", "First goal here"]);
    expect(runs[1].state).toBe("delivered");
    expect(runs[1].checkpoints).toHaveLength(2);
  });

  it("watchdog marks stale active runs blocked and resumable", () => {
    const envelope = advanceRun(
      newRunEnvelope({ runId: RUN_ID, goal: "Long running goal", now: T0 }),
      { state: "executing", detail: "Working" }, T0,
    );
    expect(watchdogState(envelope, new Date(T0.getTime() + 60_000))).toBe("executing");
    const later = new Date(T0.getTime() + 11 * 60_000);
    expect(watchdogState(envelope, later)).toBe("blocked");
    expect(resumeDecision(envelope, later)).toEqual({ ok: true, attempt: 2 });
    expect(runSummary(envelope, later).resumable).toBe(true);
  });

  it("enforces backoff, attempt cap and terminal states", () => {
    const failed = advanceRun(
      newRunEnvelope({ runId: RUN_ID, goal: "Failing goal here", now: T0 }),
      { state: "failed", detail: "Provider down", error: "Provider down" }, T0,
    );
    expect(failed.nextRetryAt).toBe(new Date(T0.getTime() + 60_000).toISOString());
    expect(resumeDecision(failed, new Date(T0.getTime() + 30_000)).ok).toBe(false);
    expect(resumeDecision(failed, new Date(T0.getTime() + 61_000))).toEqual({ ok: true, attempt: 2 });

    const exhausted = { ...failed, attempt: 3, nextRetryAt: null };
    expect(resumeDecision(exhausted, new Date(T0.getTime() + 999_000)).ok).toBe(false);

    const delivered = advanceRun(failed, { state: "delivered", detail: "Done" }, T0);
    expect(resumeDecision(delivered, T0).ok).toBe(false);
    const approval = advanceRun(failed, { state: "needs_approval", detail: "Waiting" }, T0);
    expect(resumeDecision(approval, T0).ok).toBe(false);
  });

  it("queued runs resume at the same attempt and stored answers are capped", () => {
    const queued = newRunEnvelope({ runId: RUN_ID, goal: "Queued goal here", now: T0 });
    expect(resumeDecision(queued, T0)).toEqual({ ok: true, attempt: 1 });
    const big = advanceRun(queued, { state: "delivered", detail: "Done", answer: "x".repeat(130_000) }, T0);
    expect(big.answer).toHaveLength(120_000);
  });
});
