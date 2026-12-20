import { z } from "zod";
import { GATED_CATEGORIES } from "./approval-gate";
import { READ_TOOLS } from "./plan";

/**
 * NOCA logical sandbox for SAMURA agent runs.
 *
 * Every new run carries a named sandbox manifest inside its envelope:
 * the exact workspace boundary, network policy, terminal policy, read
 * tool allowlist, approval categories, resource limits and retention
 * expiry the owner can inspect before and after the run. The mode is
 * logical today. SAMURA does not have a separate virtual computer per
 * run, and this module never claims one. A future browser, container
 * or VM provider plugs in behind the SandboxProvider contract below
 * and must prove isolation, network egress control, secret handling,
 * snapshot restore, destroy verification and cost caps before SAMURA
 * claims virtual computer capability.
 */

export const SANDBOX_MODES = ["logical", "browser", "container", "vm"] as const;
export type SandboxMode = (typeof SANDBOX_MODES)[number];

/** Days a terminal run is kept before it becomes destroy eligible. */
export const SANDBOX_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60_000;

/** States that finish a run. Blocked can still resume, so it is not terminal. */
export const TERMINAL_STATES = ["delivered", "failed"] as const;
const ACTIVE_STATES = ["planning", "executing", "verifying", "correcting"] as const;

export const sandboxLimitsSchema = z.object({
  maxAttempts: z.number().int().min(1).max(10),
  maxStoredAnswerChars: z.number().int().min(1).max(1_000_000),
  maxTraceEntries: z.number().int().min(0).max(200),
  maxEvidenceEntries: z.number().int().min(0).max(100),
  workerDeadlineSeconds: z.number().int().min(1).max(3600),
}).strict();
export type SandboxLimits = z.infer<typeof sandboxLimitsSchema>;

export const DEFAULT_SANDBOX_LIMITS: SandboxLimits = {
  maxAttempts: 3,
  maxStoredAnswerChars: 120_000,
  maxTraceEntries: 20,
  maxEvidenceEntries: 8,
  workerDeadlineSeconds: 300,
};

export const sandboxManifestSchema = z.object({
  sandboxId: z.string().min(1).max(80),
  mode: z.enum(SANDBOX_MODES),
  workspace: z.object({
    scope: z.literal("run"),
    ownerScoped: z.literal(true),
    sharedFiles: z.literal(false),
  }).strict(),
  network: z.object({
    policy: z.literal("guarded_public_https_read"),
    privateRangesBlocked: z.literal(true),
  }).strict(),
  terminal: z.object({
    policy: z.literal("browser_javascript_worker"),
    network: z.literal(false),
    timeoutSeconds: z.literal(5),
  }).strict(),
  tools: z.array(z.enum(READ_TOOLS)).max(READ_TOOLS.length),
  approvals: z.array(z.enum(GATED_CATEGORIES)).max(GATED_CATEGORIES.length),
  limits: sandboxLimitsSchema,
  createdAt: z.string().max(40),
  expiresAt: z.string().max(40).nullable(),
  destroyedAt: z.string().max(40).nullable(),
}).strict();
export type SandboxManifest = z.infer<typeof sandboxManifestSchema>;

export type SandboxPolicy = {
  tools?: readonly string[];
  limits?: Partial<SandboxLimits>;
};

function uniqueReadTools(tools: readonly string[]): Array<(typeof READ_TOOLS)[number]> {
  const allowed = new Set<string>(READ_TOOLS);
  const seen = new Set<string>();
  const result: Array<(typeof READ_TOOLS)[number]> = [];
  for (const tool of tools) {
    if (allowed.has(tool) && !seen.has(tool)) {
      seen.add(tool);
      result.push(tool as (typeof READ_TOOLS)[number]);
    }
  }
  return result;
}

/**
 * Create the manifest for one run. The sandbox id is derived from the
 * run id, so it is stable for the life of the run. Expiry stays null
 * until the run reaches a terminal state: a run waiting for approval
 * never expires.
 */
export function createSandboxManifest(input: {
  runId: string;
  now?: Date;
  policy?: SandboxPolicy;
}): SandboxManifest {
  const now = input.now ?? new Date();
  return sandboxManifestSchema.parse({
    sandboxId: "sandbox-" + input.runId,
    mode: "logical",
    workspace: { scope: "run", ownerScoped: true, sharedFiles: false },
    network: { policy: "guarded_public_https_read", privateRangesBlocked: true },
    terminal: { policy: "browser_javascript_worker", network: false, timeoutSeconds: 5 },
    tools: uniqueReadTools(input.policy?.tools ?? READ_TOOLS),
    approvals: [...GATED_CATEGORIES],
    limits: { ...DEFAULT_SANDBOX_LIMITS, ...(input.policy?.limits ?? {}) },
    createdAt: now.toISOString(),
    expiresAt: null,
    destroyedAt: null,
  });
}

/**
 * Narrow the allowlist to the tools the plan actually chose. The plan
 * can only pick from the read tools, so this can never widen access.
 */
export function withPlannedTools(
  manifest: SandboxManifest,
  plannedTools: readonly string[],
): SandboxManifest {
  return sandboxManifestSchema.parse({ ...manifest, tools: uniqueReadTools(plannedTools) });
}

/**
 * Retention expiry for a state change. Terminal runs expire 30 days
 * after they finish. A run waiting for approval never expires, and a
 * resumed run clears any earlier expiry until it finishes again.
 */
export function sandboxExpiryForState(state: string, now = new Date()): string | null {
  if ((TERMINAL_STATES as readonly string[]).includes(state)) {
    return new Date(now.getTime() + SANDBOX_RETENTION_DAYS * DAY_MS).toISOString();
  }
  return null;
}

export type RetentionDecision = {
  expiresAt: string | null;
  destroyEligible: boolean;
  label: string;
};

/**
 * Retention view for one run. Automatic deletion stays off: passing
 * the retention date only labels the run destroy eligible for manual
 * destroy by its owner.
 */
export function retentionDecision(input: {
  state: string;
  expiresAt: string | null;
  updatedAt: string;
  now?: Date;
}): RetentionDecision {
  const now = input.now ?? new Date();
  if (input.state === "needs_approval") {
    return { expiresAt: null, destroyEligible: false, label: "No expiry while waiting for your approval" };
  }
  if (!(TERMINAL_STATES as readonly string[]).includes(input.state)) {
    return { expiresAt: null, destroyEligible: false, label: "Retention starts when this run finishes" };
  }
  const expiresAt = input.expiresAt
    ?? new Date(Date.parse(input.updatedAt) + SANDBOX_RETENTION_DAYS * DAY_MS).toISOString();
  const eligible = Date.parse(expiresAt) <= now.getTime();
  return {
    expiresAt,
    destroyEligible: eligible,
    label: eligible
      ? "Past the 30 day retention date. Destroy eligible, deletion is manual only"
      : "Kept until " + expiresAt.slice(0, 10) + ", then destroy eligible. Deletion is manual only",
  };
}

export type DestroyDecision =
  | { ok: true }
  | { ok: false; reason: string };

/**
 * Destroy refusal for active runs. Planning, executing, verifying and
 * correcting runs with a fresh heartbeat are still working and refuse
 * destroy. A stale heartbeat means the worker died, so the owner may
 * destroy. Queued, blocked, delivered, failed and needs approval runs
 * may be destroyed by their owner.
 */
export function destroyDecision(input: {
  state: string;
  heartbeatAt: string;
  staleHeartbeatMs: number;
  now?: Date;
}): DestroyDecision {
  const now = input.now ?? new Date();
  if (!(ACTIVE_STATES as readonly string[]).includes(input.state)) return { ok: true };
  const heartbeat = Date.parse(input.heartbeatAt);
  const stale = Number.isNaN(heartbeat) || now.getTime() - heartbeat > input.staleHeartbeatMs;
  if (stale) return { ok: true };
  return {
    ok: false,
    reason: "This run is still active (" + input.state + "). Wait for it to finish, or for its heartbeat to go stale, then destroy it.",
  };
}

/** The exact confirm word a destroy request must carry. */
export function isDestroyConfirm(body: unknown): boolean {
  return Boolean(body) && typeof body === "object"
    && (body as { confirm?: unknown }).confirm === "DESTROY";
}

export type SandboxEvent = {
  at: string | null;
  kind: "checkpoint" | "tool" | "handoff" | "browser_evidence";
  label: string;
  detail: string;
  ok: boolean | null;
};

/**
 * Readable event log for one run. Checkpoints and browser evidence
 * carry timestamps and sort in time order. Trace and handoff entries
 * have no stored timestamp, so they follow in recorded order with an
 * honest null time instead of an invented one.
 */
export function buildEventLog(run: {
  checkpoints: Array<{ state: string; at: string; detail: string }>;
  trace: Array<{ tool: string; detail: string; ok: boolean }>;
  handoffs: Array<{ role: string; tool: string; ok: boolean; detail: string }>;
  browserEvidence: Array<{ finalUrl: string; status: number; title: string; fetchedAt: string }>;
}): SandboxEvent[] {
  const timed: SandboxEvent[] = [
    ...run.checkpoints.map((checkpoint) => ({
      at: checkpoint.at,
      kind: "checkpoint" as const,
      label: checkpoint.state.replace(/_/g, " "),
      detail: checkpoint.detail,
      ok: null,
    })),
    ...run.browserEvidence.map((evidence) => ({
      at: evidence.fetchedAt,
      kind: "browser_evidence" as const,
      label: "browser read " + evidence.status,
      detail: (evidence.title ? evidence.title + " at " : "") + evidence.finalUrl,
      ok: evidence.status >= 200 && evidence.status < 400,
    })),
  ].sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const untimed: SandboxEvent[] = [
    ...run.trace.map((entry) => ({
      at: null,
      kind: "tool" as const,
      label: entry.tool.replace(/_/g, " "),
      detail: entry.detail,
      ok: entry.ok,
    })),
    ...run.handoffs.map((handoff) => ({
      at: null,
      kind: "handoff" as const,
      label: handoff.role.replace(/_/g, " ") + " handoff",
      detail: handoff.detail,
      ok: handoff.ok,
    })),
  ];
  return [...timed, ...untimed];
}

export type RunExportFile = { path: string; content: string };

/**
 * One downloadable record of a run, built from the owner summary the
 * browser already fetched. Export before destroy keeps the goal,
 * checkpoints, trace, handoffs, evidence, verification, answer and
 * files in the owner hands before permanent deletion.
 */
export function buildRunExport(
  run: Record<string, unknown>,
  files: RunExportFile[],
  exportedAt = new Date(),
) {
  return {
    kind: "samura_run_export",
    version: 1,
    exportedAt: exportedAt.toISOString(),
    run,
    files,
  };
}

/**
 * Provider contract for a real computer later. The logical provider
 * below is the only implementation today. It records the boundary and
 * refuses tool execution itself, because read tools run through the
 * guarded SAMURA paths, not inside a separate machine.
 */
export interface SandboxProvider {
  readonly mode: SandboxMode;
  createSandbox(runId: string, policy?: SandboxPolicy): Promise<SandboxManifest>;
  executeReadTool(
    sandboxId: string,
    tool: string,
    input: unknown,
  ): Promise<{ ok: boolean; detail: string }>;
  snapshot(sandboxId: string): Promise<{ sandboxId: string; mode: SandboxMode; manifest: SandboxManifest; capturedAt: string } | null>;
  destroySandbox(sandboxId: string): Promise<{ destroyed: boolean; destroyedAt: string | null }>;
  getEventLog(sandboxId: string): Promise<SandboxEvent[]>;
}

export class LogicalSandboxProvider implements SandboxProvider {
  readonly mode = "logical" as const;
  private manifests = new Map<string, SandboxManifest>();
  private events = new Map<string, SandboxEvent[]>();

  async createSandbox(runId: string, policy?: SandboxPolicy): Promise<SandboxManifest> {
    const manifest = createSandboxManifest({ runId, policy });
    this.manifests.set(manifest.sandboxId, manifest);
    if (!this.events.has(manifest.sandboxId)) this.events.set(manifest.sandboxId, []);
    return manifest;
  }

  async executeReadTool(
    sandboxId: string,
    tool: string,
    // Input is accepted for contract compatibility and never executed here.
    _input?: unknown,
  ): Promise<{ ok: boolean; detail: string }> {
    void _input;
    const manifest = this.manifests.get(sandboxId);
    if (!manifest) return { ok: false, detail: "Unknown sandbox. Create it before running tools." };
    if (manifest.destroyedAt) return { ok: false, detail: "This sandbox was destroyed." };
    if (!manifest.tools.includes(tool as (typeof READ_TOOLS)[number])) {
      return { ok: false, detail: "Tool " + tool + " is not in this sandbox allowlist." };
    }
    return {
      ok: false,
      detail: "The logical sandbox records the boundary only. Read tools run through the guarded SAMURA paths, not inside a separate machine.",
    };
  }

  async snapshot(sandboxId: string) {
    const manifest = this.manifests.get(sandboxId);
    if (!manifest) return null;
    return {
      sandboxId,
      mode: this.mode,
      manifest: { ...manifest },
      capturedAt: new Date().toISOString(),
    };
  }

  async destroySandbox(sandboxId: string): Promise<{ destroyed: boolean; destroyedAt: string | null }> {
    const manifest = this.manifests.get(sandboxId);
    if (!manifest) return { destroyed: false, destroyedAt: null };
    const destroyedAt = manifest.destroyedAt ?? new Date().toISOString();
    this.manifests.set(sandboxId, { ...manifest, destroyedAt });
    return { destroyed: true, destroyedAt };
  }

  async getEventLog(sandboxId: string): Promise<SandboxEvent[]> {
    return [...(this.events.get(sandboxId) ?? [])];
  }

  /** Record an event against a sandbox this provider created. */
  recordEvent(sandboxId: string, event: SandboxEvent): void {
    const list = this.events.get(sandboxId) ?? [];
    list.push(event);
    this.events.set(sandboxId, list);
  }
}
