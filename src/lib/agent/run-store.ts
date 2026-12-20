import { z } from "zod";
import { AGENT_STATES, type AgentState } from "./lifecycle";

/**
 * Durable agent run store, no migration required.
 *
 * Every state change appends one immutable envelope row to the existing
 * usage_record table (provider "samura-agent", model "run-store",
 * status = run state, metadata = envelope below). The latest envelope
 * per runId is the current state; the full chain is the audit history.
 * Rows are owner scoped by user_id and the existing row level security
 * policy on usage_record, so a run can only ever be read or resumed by
 * its owner. A dedicated agent_run table with a cron discovery policy
 * is the planned upgrade and needs explicit migration approval.
 */
export const RUN_STORE_PROVIDER = "samura-agent";
export const RUN_STORE_MODEL = "run-store";
export const MAX_RUN_ATTEMPTS = 3;
export const STALE_HEARTBEAT_MS = 10 * 60_000;
export const MAX_STORED_ANSWER_CHARS = 20_000;

const checkpointSchema = z.object({
  state: z.enum(AGENT_STATES),
  at: z.string().max(40),
  detail: z.string().max(500),
}).strict();

const traceSchema = z.object({
  tool: z.string().max(60),
  detail: z.string().max(500),
  ok: z.boolean(),
}).strict();

const handoffSchema = z.object({
  role: z.string().max(60),
  tool: z.string().max(60),
  ok: z.boolean(),
  detail: z.string().max(500),
}).strict();

const browserEvidenceSchema = z.object({
  url: z.string().max(2000),
  finalUrl: z.string().max(2000),
  status: z.number().int(),
  title: z.string().max(300),
  bytes: z.number().int().nonnegative(),
  contentHash: z.string().max(80),
  fetchedAt: z.string().max(40),
}).strict();

export const runEnvelopeSchema = z.object({
  kind: z.literal("samura_agent_run"),
  version: z.literal(1),
  runId: z.string().uuid(),
  goal: z.string().min(3).max(2000),
  state: z.enum(AGENT_STATES),
  attempt: z.number().int().min(1).max(MAX_RUN_ATTEMPTS),
  checkpoints: z.array(checkpointSchema).max(60),
  trace: z.array(traceSchema).max(20).default([]),
  handoffs: z.array(handoffSchema).max(20).default([]),
  browserEvidence: z.array(browserEvidenceSchema).max(8).default([]),
  sources: z.array(z.object({ title: z.string().max(300), url: z.string().max(2000) }).strict()).max(30).default([]),
  answer: z.string().max(MAX_STORED_ANSWER_CHARS).nullable().default(null),
  proposedAction: z.unknown().nullable().default(null),
  proposedDescription: z.string().max(500).nullable().default(null),
  verification: z.object({ ok: z.boolean(), problems: z.array(z.string().max(500)).max(10) }).strict().nullable().default(null),
  error: z.string().max(1000).nullable().default(null),
  heartbeatAt: z.string().max(40),
  nextRetryAt: z.string().max(40).nullable().default(null),
  createdAt: z.string().max(40),
  updatedAt: z.string().max(40),
}).strict();

export type RunEnvelope = z.infer<typeof runEnvelopeSchema>;

export function newRunEnvelope(input: { runId: string; goal: string; now?: Date }): RunEnvelope {
  const now = (input.now ?? new Date()).toISOString();
  return runEnvelopeSchema.parse({
    kind: "samura_agent_run",
    version: 1,
    runId: input.runId,
    goal: input.goal,
    state: "queued",
    attempt: 1,
    checkpoints: [{ state: "queued", at: now, detail: "Objective received and queued" }],
    heartbeatAt: now,
    createdAt: now,
    updatedAt: now,
  });
}

/** Parse a stored metadata value; returns null for anything foreign. */
export function parseRunEnvelope(value: unknown): RunEnvelope | null {
  const parsed = runEnvelopeSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Latest envelope per run, newest run first. Input rows may arrive in
 * any order; updatedAt decides which envelope is current.
 */
export function latestRuns(envelopes: RunEnvelope[], limit = 20): RunEnvelope[] {
  const byRun = new Map<string, RunEnvelope>();
  for (const envelope of envelopes) {
    const current = byRun.get(envelope.runId);
    if (!current || envelope.updatedAt >= current.updatedAt) byRun.set(envelope.runId, envelope);
  }
  return [...byRun.values()]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, limit);
}

const ACTIVE_STATES: AgentState[] = ["planning", "executing", "verifying", "correcting"];

/**
 * Watchdog view: an active run whose heartbeat went stale means the
 * process that owned it died (deploy, timeout, restart). It is shown
 * as blocked and becomes resumable instead of spinning forever.
 */
export function watchdogState(envelope: RunEnvelope, now = new Date()): AgentState {
  if (!ACTIVE_STATES.includes(envelope.state)) return envelope.state;
  const heartbeat = Date.parse(envelope.heartbeatAt);
  if (Number.isNaN(heartbeat)) return "blocked";
  return now.getTime() - heartbeat > STALE_HEARTBEAT_MS ? "blocked" : envelope.state;
}

/** Exponential backoff between attempts: 1 minute, then 5 minutes. */
export function retryDelayMs(attempt: number): number {
  return attempt <= 1 ? 60_000 : 5 * 60_000;
}

export type ResumeDecision =
  | { ok: true; attempt: number }
  | { ok: false; reason: string };

/**
 * Resume and retry policy. Queued runs start at attempt 1. Blocked or
 * failed runs retry with backoff up to MAX_RUN_ATTEMPTS. Delivered and
 * needs_approval runs never silently rerun: approval goes through the
 * explicit approve action, and a delivered answer stays delivered.
 */
export function resumeDecision(envelope: RunEnvelope, now = new Date()): ResumeDecision {
  const state = watchdogState(envelope, now);
  if (state === "delivered") return { ok: false, reason: "This run already delivered. Start a new goal to run again." };
  if (state === "needs_approval") return { ok: false, reason: "This run is waiting for your approval, not a retry." };
  if (ACTIVE_STATES.includes(state)) return { ok: false, reason: "This run is still active. Wait for it to finish or go stale." };
  if (state === "queued") return { ok: true, attempt: envelope.attempt };
  if (envelope.attempt >= MAX_RUN_ATTEMPTS) {
    return { ok: false, reason: "This run used all " + MAX_RUN_ATTEMPTS + " attempts. Start a new goal." };
  }
  if (envelope.nextRetryAt && Date.parse(envelope.nextRetryAt) > now.getTime()) {
    return { ok: false, reason: "Retry backoff is active until " + envelope.nextRetryAt + "." };
  }
  return { ok: true, attempt: envelope.attempt + 1 };
}

/** Next envelope for a state change, with checkpoint and heartbeat. */
export function advanceRun(
  envelope: RunEnvelope,
  patch: Partial<RunEnvelope> & { state: AgentState; detail: string },
  now = new Date(),
): RunEnvelope {
  const at = now.toISOString();
  const { detail, ...rest } = patch;
  const next: RunEnvelope = {
    ...envelope,
    ...rest,
    checkpoints: [...envelope.checkpoints, { state: patch.state, at, detail: detail.slice(0, 500) }].slice(-60),
    heartbeatAt: at,
    updatedAt: at,
    nextRetryAt:
      patch.state === "failed" || patch.state === "blocked"
        ? new Date(now.getTime() + retryDelayMs(envelope.attempt)).toISOString()
        : null,
  };
  if (next.answer && next.answer.length > MAX_STORED_ANSWER_CHARS) {
    next.answer = next.answer.slice(0, MAX_STORED_ANSWER_CHARS);
  }
  return runEnvelopeSchema.parse(next);
}

/** Public history view: no raw proposed action payload beyond its label. */
export function runSummary(envelope: RunEnvelope, now = new Date()) {
  const state = watchdogState(envelope, now);
  return {
    runId: envelope.runId,
    goal: envelope.goal,
    state,
    storedState: envelope.state,
    attempt: envelope.attempt,
    maxAttempts: MAX_RUN_ATTEMPTS,
    checkpoints: envelope.checkpoints,
    trace: envelope.trace,
    handoffs: envelope.handoffs,
    browserEvidence: envelope.browserEvidence,
    sources: envelope.sources,
    answer: envelope.answer,
    proposedDescription: envelope.proposedDescription,
    verification: envelope.verification,
    error: envelope.error,
    heartbeatAt: envelope.heartbeatAt,
    nextRetryAt: envelope.nextRetryAt,
    createdAt: envelope.createdAt,
    updatedAt: envelope.updatedAt,
    resumable: resumeDecision(envelope, now).ok,
  };
}
