import { describe, expect, it } from "vitest";
import {
  buildEventLog, buildRunExport, createSandboxManifest, destroyDecision,
  isDestroyConfirm, LogicalSandboxProvider, retentionDecision,
  sandboxExpiryForState, withPlannedTools,
} from "./sandbox";
import { advanceRun, newRunEnvelope, parseRunEnvelope, runSummary } from "./run-store";

const RUN_ID = "123e4567-e89b-42d3-a456-426614174000";
const T0 = new Date("2026-12-21T00:00:00Z");
const DAY = 24 * 60 * 60_000;

describe("NOCA logical sandbox manifest", () => {
  it("creates a logical manifest with the exact boundary and no expiry", () => {
    const manifest = createSandboxManifest({ runId: RUN_ID, now: T0 });
    expect(manifest.sandboxId).toBe("sandbox-" + RUN_ID);
    expect(manifest.mode).toBe("logical");
    expect(manifest.workspace).toEqual({ scope: "run", ownerScoped: true, sharedFiles: false });
    expect(manifest.network.policy).toBe("guarded_public_https_read");
    expect(manifest.network.privateRangesBlocked).toBe(true);
    expect(manifest.terminal).toEqual({
      policy: "browser_javascript_worker", network: false, timeoutSeconds: 5,
    });
    expect(manifest.tools).toContain("web_fetch");
    expect(manifest.approvals).toEqual([
      "write", "publish", "deploy", "delete", "spend", "external_communication",
    ]);
    expect(manifest.expiresAt).toBeNull();
    expect(manifest.destroyedAt).toBeNull();
  });

  it("narrows tools to the plan and can never widen past read tools", () => {
    const manifest = createSandboxManifest({ runId: RUN_ID, now: T0 });
    const narrowed = withPlannedTools(manifest, ["web_fetch", "web_fetch", "save_memory", "shell"]);
    expect(narrowed.tools).toEqual(["web_fetch"]);
  });

  it("new runs store the manifest and old envelopes still parse", () => {
    const envelope = newRunEnvelope({ runId: RUN_ID, goal: "Research the market", now: T0 });
    expect(envelope.sandbox?.mode).toBe("logical");
    expect(parseRunEnvelope(JSON.parse(JSON.stringify(envelope)))?.sandbox?.sandboxId)
      .toBe("sandbox-" + RUN_ID);
    const legacy = { ...envelope } as Record<string, unknown>;
    delete legacy.sandbox;
    const parsed = parseRunEnvelope(legacy);
    expect(parsed?.runId).toBe(RUN_ID);
    expect(parsed?.sandbox).toBeUndefined();
    const summary = runSummary(parsed!, T0);
    expect(summary.sandboxRecorded).toBe(false);
    expect(summary.sandbox.mode).toBe("logical");
  });

  it("terminal runs expire in 30 days and approval never expires", () => {
    expect(sandboxExpiryForState("delivered", T0)).toBe(new Date(T0.getTime() + 30 * DAY).toISOString());
    expect(sandboxExpiryForState("failed", T0)).toBe(new Date(T0.getTime() + 30 * DAY).toISOString());
    expect(sandboxExpiryForState("needs_approval", T0)).toBeNull();
    expect(sandboxExpiryForState("executing", T0)).toBeNull();
    const delivered = advanceRun(
      newRunEnvelope({ runId: RUN_ID, goal: "Finish this goal", now: T0 }),
      { state: "delivered", detail: "Done", answer: "Result" }, T0,
    );
    expect(delivered.sandbox?.expiresAt).toBe(new Date(T0.getTime() + 30 * DAY).toISOString());
    const waiting = advanceRun(delivered, { state: "needs_approval", detail: "Waiting" }, T0);
    expect(waiting.sandbox?.expiresAt).toBeNull();
  });

  it("retention labels only terminal runs past the date, manual only", () => {
    const base = { expiresAt: new Date(T0.getTime() + 30 * DAY).toISOString(), updatedAt: T0.toISOString() };
    expect(retentionDecision({ state: "delivered", ...base, now: new Date(T0.getTime() + 29 * DAY) }).destroyEligible).toBe(false);
    const eligible = retentionDecision({ state: "delivered", ...base, now: new Date(T0.getTime() + 31 * DAY) });
    expect(eligible.destroyEligible).toBe(true);
    expect(eligible.label).toContain("manual only");
    expect(retentionDecision({ state: "needs_approval", ...base, now: new Date(T0.getTime() + 90 * DAY) }).destroyEligible).toBe(false);
    expect(retentionDecision({ state: "blocked", ...base, now: new Date(T0.getTime() + 90 * DAY) }).destroyEligible).toBe(false);
    expect(retentionDecision({ state: "queued", ...base, now: new Date(T0.getTime() + 90 * DAY) }).destroyEligible).toBe(false);
  });

  it("destroy refuses fresh active runs and allows stale or finished runs", () => {
    const staleMs = 10 * 60_000;
    const fresh = destroyDecision({
      state: "executing", heartbeatAt: T0.toISOString(), staleHeartbeatMs: staleMs,
      now: new Date(T0.getTime() + 60_000),
    });
    expect(fresh.ok).toBe(false);
    if (!fresh.ok) expect(fresh.reason).toContain("still active");
    for (const state of ["planning", "verifying", "correcting"]) {
      expect(destroyDecision({
        state, heartbeatAt: T0.toISOString(), staleHeartbeatMs: staleMs,
        now: new Date(T0.getTime() + 60_000),
      }).ok).toBe(false);
    }
    expect(destroyDecision({
      state: "executing", heartbeatAt: T0.toISOString(), staleHeartbeatMs: staleMs,
      now: new Date(T0.getTime() + 11 * 60_000),
    }).ok).toBe(true);
    for (const state of ["queued", "blocked", "delivered", "failed", "needs_approval"]) {
      expect(destroyDecision({
        state, heartbeatAt: T0.toISOString(), staleHeartbeatMs: staleMs, now: T0,
      }).ok).toBe(true);
    }
  });

  it("destroy needs the exact confirm word", () => {
    expect(isDestroyConfirm({ confirm: "DESTROY" })).toBe(true);
    expect(isDestroyConfirm({ confirm: "destroy" })).toBe(false);
    expect(isDestroyConfirm({})).toBe(false);
    expect(isDestroyConfirm(null)).toBe(false);
    expect(isDestroyConfirm("DESTROY")).toBe(false);
  });

  it("event log sorts timed entries and labels untimed entries honestly", () => {
    const log = buildEventLog({
      checkpoints: [
        { state: "delivered", at: "2026-12-21T00:02:00Z", detail: "Done" },
        { state: "queued", at: "2026-12-21T00:00:00Z", detail: "Queued" },
      ],
      trace: [{ tool: "web_fetch", detail: "Fetched page", ok: true }],
      handoffs: [{ role: "browser_operator", tool: "web_fetch", ok: true, detail: "Read page" }],
      browserEvidence: [{
        finalUrl: "https://example.com/", status: 200, title: "Example",
        fetchedAt: "2026-12-21T00:01:00Z",
      }],
    });
    expect(log.map((event) => event.kind)).toEqual([
      "checkpoint", "browser_evidence", "checkpoint", "tool", "handoff",
    ]);
    expect(log[3].at).toBeNull();
    expect(log[4].at).toBeNull();
  });

  it("export record carries the run and its files", () => {
    const record = buildRunExport(
      { runId: RUN_ID, goal: "Build it", answer: "files inside" },
      [{ path: "src/app/page.tsx", content: "export default function Page() {}" }],
      T0,
    );
    expect(record.kind).toBe("samura_run_export");
    expect(record.exportedAt).toBe(T0.toISOString());
    expect(record.files[0].path).toBe("src/app/page.tsx");
  });

  it("logical provider honours the contract without claiming a machine", async () => {
    const provider = new LogicalSandboxProvider();
    const manifest = await provider.createSandbox(RUN_ID, { tools: ["web_fetch"] });
    expect(manifest.mode).toBe("logical");
    const refused = await provider.executeReadTool(manifest.sandboxId, "web_search", {});
    expect(refused.ok).toBe(false);
    expect(refused.detail).toContain("allowlist");
    const logical = await provider.executeReadTool(manifest.sandboxId, "web_fetch", {});
    expect(logical.ok).toBe(false);
    expect(logical.detail).toContain("not inside a separate machine");
    const snapshot = await provider.snapshot(manifest.sandboxId);
    expect(snapshot?.manifest.sandboxId).toBe(manifest.sandboxId);
    provider.recordEvent(manifest.sandboxId, {
      at: T0.toISOString(), kind: "checkpoint", label: "queued", detail: "Queued", ok: null,
    });
    expect(await provider.getEventLog(manifest.sandboxId)).toHaveLength(1);
    const destroyed = await provider.destroySandbox(manifest.sandboxId);
    expect(destroyed.destroyed).toBe(true);
    expect(destroyed.destroyedAt).toBeTruthy();
    expect((await provider.snapshot(manifest.sandboxId))?.manifest.destroyedAt).toBe(destroyed.destroyedAt);
    expect((await provider.destroySandbox("sandbox-missing")).destroyed).toBe(false);
  });
});
