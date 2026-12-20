import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { agentRunAudit, agentRuns, usageRecords } from "@/db/schema";
import { withUserTransaction } from "@/db/user-transaction";
import {
  latestRuns, parseRunEnvelope, RUN_STORE_MODEL, RUN_STORE_PROVIDER, STALE_HEARTBEAT_MS,
  type RunEnvelope,
} from "./run-store";
import { destroyDecision } from "./sandbox";
import { claimPredicateSql } from "./worker-policy";

export type RunActor = "owner" | "worker" | "cron" | "system";

const TERMINAL_OR_WAITING = ["delivered", "needs_approval", "failed", "blocked"];

/**
 * Primary run store is the dedicated agent_run table (migration 0009)
 * with an agent_run_audit row per state change. Owner scoped through
 * withUserTransaction, so row level security applies. During rollout,
 * before the production migration lands, writes fall back to the legacy
 * append only usage_record envelope so queueing never breaks, and reads
 * merge both stores with the newest envelope per run winning.
 */
export async function persistRun(
  userId: string,
  envelope: RunEnvelope,
  options: { actor?: RunActor; claimToken?: string; detail?: string } = {},
): Promise<void> {
  const actor = options.actor ?? "owner";
  try {
    await withUserTransaction(userId, async (tx) => {
      const clearClaim = TERMINAL_OR_WAITING.includes(envelope.state);
      await tx.insert(agentRuns).values({
        id: envelope.runId,
        userId,
        goal: envelope.goal,
        state: envelope.state,
        attempt: envelope.attempt,
        envelope,
        claimToken: options.claimToken ?? null,
        claimedAt: options.claimToken ? new Date() : null,
        heartbeatAt: new Date(envelope.heartbeatAt),
        nextRetryAt: envelope.nextRetryAt ? new Date(envelope.nextRetryAt) : null,
        createdAt: new Date(envelope.createdAt),
        updatedAt: new Date(envelope.updatedAt),
      }).onConflictDoUpdate({
        target: agentRuns.id,
        set: {
          goal: envelope.goal,
          state: envelope.state,
          attempt: envelope.attempt,
          envelope,
          heartbeatAt: new Date(envelope.heartbeatAt),
          nextRetryAt: envelope.nextRetryAt ? new Date(envelope.nextRetryAt) : null,
          updatedAt: new Date(envelope.updatedAt),
          ...(clearClaim
            ? { claimToken: null, claimedAt: null }
            : options.claimToken
              ? { claimToken: options.claimToken, claimedAt: new Date() }
              : {}),
        },
        setWhere: eq(agentRuns.userId, userId),
      });
      await tx.insert(agentRunAudit).values({
        runId: envelope.runId,
        userId,
        event: "state_" + envelope.state,
        state: envelope.state,
        actor,
        detail: (options.detail ?? envelope.checkpoints.at(-1)?.detail ?? "").slice(0, 500),
        metadata: { attempt: envelope.attempt },
      });
    });
    return;
  } catch {
    await withUserTransaction(userId, async (tx) => {
      await tx.insert(usageRecords).values({
        userId,
        provider: RUN_STORE_PROVIDER,
        model: RUN_STORE_MODEL,
        status: envelope.state,
        metadata: envelope,
      });
    });
  }
}

async function loadLegacyEnvelopes(userId: string, limit: number): Promise<RunEnvelope[]> {
  const rows = await withUserTransaction(userId, async (tx) => tx
    .select({ metadata: usageRecords.metadata })
    .from(usageRecords)
    .where(and(
      eq(usageRecords.userId, userId),
      eq(usageRecords.provider, RUN_STORE_PROVIDER),
      eq(usageRecords.model, RUN_STORE_MODEL),
    ))
    .orderBy(desc(usageRecords.createdAt))
    .limit(limit));
  return rows
    .map((row) => parseRunEnvelope(row.metadata))
    .filter((envelope): envelope is RunEnvelope => envelope !== null);
}

async function loadTableEnvelopes(userId: string, limit: number): Promise<RunEnvelope[]> {
  try {
    const rows = await withUserTransaction(userId, async (tx) => tx
      .select({ envelope: agentRuns.envelope })
      .from(agentRuns)
      .where(eq(agentRuns.userId, userId))
      .orderBy(desc(agentRuns.updatedAt))
      .limit(limit));
    return rows
      .map((row) => parseRunEnvelope(row.envelope))
      .filter((envelope): envelope is RunEnvelope => envelope !== null);
  } catch {
    return [];
  }
}

export async function listRuns(userId: string, limit = 20): Promise<RunEnvelope[]> {
  const [table, legacy] = await Promise.all([
    loadTableEnvelopes(userId, 100),
    loadLegacyEnvelopes(userId, 400).catch(() => [] as RunEnvelope[]),
  ]);
  return latestRuns([...table, ...legacy], limit);
}

export async function loadRun(userId: string, runId: string): Promise<RunEnvelope | null> {
  const runs = await listRuns(userId, 100);
  return runs.find((run) => run.runId === runId) ?? null;
}

export type ClaimedRun = {
  runId: string;
  userId: string;
  envelope: RunEnvelope;
  claimToken: string;
  attempt: number;
  recovery: boolean;
};

type ClaimRow = {
  id: string;
  user_id: string;
  envelope: unknown;
  attempt: number;
  previous_state: string;
};

/**
 * Atomic claim. One UPDATE with the claim predicate from worker-policy:
 * queued due, blocked or failed past backoff, or active with a stale
 * heartbeat, always under the attempt cap. Two workers, or a worker and
 * the owner, racing the same run produce exactly one winner because the
 * loser predicate no longer matches the fresh planning heartbeat.
 * Owner claims run owner scoped. Worker claims run under the cron
 * discovery policy, which can only select and update agent_run rows.
 */
export async function claimRun(input: {
  runId: string;
  userId?: string;
  now?: Date;
}): Promise<ClaimedRun | null> {
  const now = input.now ?? new Date();
  const { staleBeforeIso, maxAttempts, nowIso } = claimPredicateSql(now.toISOString());
  const claimToken = crypto.randomUUID();
  const ownerId = input.userId ?? null;

  const claimSql = sql`
    UPDATE public.agent_run AS r
    SET state = 'planning',
        attempt = CASE WHEN r.state = 'queued' THEN r.attempt ELSE r.attempt + 1 END,
        claim_token = ${claimToken}::uuid,
        claimed_at = ${nowIso}::timestamptz,
        heartbeat_at = ${nowIso}::timestamptz,
        next_retry_at = NULL,
        updated_at = ${nowIso}::timestamptz,
        envelope = jsonb_set(
          jsonb_set(
            jsonb_set(r.envelope, '{state}', '"planning"'::jsonb),
            '{attempt}',
            to_jsonb(CASE WHEN r.state = 'queued' THEN r.attempt ELSE r.attempt + 1 END)
          ),
          '{heartbeatAt}', to_jsonb(${nowIso}::text)
        )
    FROM (SELECT id, state AS previous_state FROM public.agent_run WHERE id = ${input.runId}::uuid) AS prev
    WHERE r.id = prev.id
      AND (${ownerId}::text IS NULL OR r.user_id = ${ownerId}::text)
      AND (
        (r.state = 'queued' AND (r.next_retry_at IS NULL OR r.next_retry_at <= ${nowIso}::timestamptz))
        OR (r.state IN ('blocked','failed') AND r.attempt < ${maxAttempts}
            AND (r.next_retry_at IS NULL OR r.next_retry_at <= ${nowIso}::timestamptz))
        OR (r.state IN ('planning','executing','verifying','correcting')
            AND r.attempt < ${maxAttempts}
            AND r.heartbeat_at <= ${staleBeforeIso}::timestamptz)
      )
    RETURNING r.id, r.user_id, r.envelope, r.attempt, prev.previous_state
  `;

  const runClaim = async (tx: { execute: (query: unknown) => Promise<unknown> }) => {
    const result = await tx.execute(claimSql) as { rows?: ClaimRow[] };
    return result.rows?.[0] ?? null;
  };

  let row: ClaimRow | null = null;
  try {
    if (input.userId) {
      row = await withUserTransaction(input.userId, async (tx) =>
        runClaim(tx as unknown as { execute: (q: unknown) => Promise<unknown> }));
    } else {
      row = await getDb().transaction(async (tx) => {
        if (process.env.SAMURA_RLS_ENABLED === "true") {
          await tx.execute(sql`SET LOCAL ROLE samura_runtime`);
          await tx.execute(sql`select set_config('app.cron', '1', true)`);
        }
        return runClaim(tx as unknown as { execute: (q: unknown) => Promise<unknown> });
      });
    }
  } catch {
    return null;
  }
  if (!row) return null;
  const envelope = parseRunEnvelope(row.envelope);
  if (!envelope) return null;
  return {
    runId: row.id,
    userId: row.user_id,
    envelope: { ...envelope, state: "planning", attempt: Number(row.attempt) },
    claimToken,
    attempt: Number(row.attempt),
    recovery: ["planning", "executing", "verifying", "correcting"].includes(row.previous_state),
  };
}

/**
 * Cron discovery: ids of claimable runs across users, oldest first.
 * Runs under app.cron=1, which the discovery policy limits to SELECT
 * and UPDATE on agent_run. Returns ids only; the claim rechecks the
 * predicate atomically, so a stale discovery list cannot double run.
 */
export async function discoverClaimableRunIds(limit = 3, now = new Date()): Promise<string[]> {
  const { staleBeforeIso, maxAttempts, nowIso } = claimPredicateSql(now.toISOString());
  try {
    const rows = await getDb().transaction(async (tx) => {
      if (process.env.SAMURA_RLS_ENABLED === "true") {
        await tx.execute(sql`SET LOCAL ROLE samura_runtime`);
        await tx.execute(sql`select set_config('app.cron', '1', true)`);
      }
      const result = await tx.execute(sql`
        SELECT id FROM public.agent_run
        WHERE (state = 'queued' AND (next_retry_at IS NULL OR next_retry_at <= ${nowIso}::timestamptz))
           OR (state IN ('blocked','failed') AND attempt < ${maxAttempts}
               AND (next_retry_at IS NULL OR next_retry_at <= ${nowIso}::timestamptz))
           OR (state IN ('planning','executing','verifying','correcting')
               AND attempt < ${maxAttempts}
               AND heartbeat_at <= ${staleBeforeIso}::timestamptz)
        ORDER BY created_at ASC
        LIMIT ${Math.min(Math.max(limit, 1), 10)}
      `) as unknown as { rows?: Array<{ id: string }> };
      return result.rows ?? [];
    });
    return rows.map((row) => row.id);
  } catch {
    return [];
  }
}

export async function auditRunEvent(input: {
  userId: string;
  runId: string;
  event: string;
  state: RunEnvelope["state"];
  actor: RunActor;
  detail: string;
}): Promise<void> {
  await withUserTransaction(input.userId, async (tx) => {
    await tx.insert(agentRunAudit).values({
      runId: input.runId,
      userId: input.userId,
      event: input.event.slice(0, 48),
      state: input.state,
      actor: input.actor,
      detail: input.detail.slice(0, 500),
    });
  });
}

/** Legacy store model for the content free destroy tombstone. */
export const SANDBOX_TOMBSTONE_MODEL = "sandbox-tombstone";

export type DestroyRunResult =
  | { destroyed: true; runId: string }
  | { destroyed: false; reason: "not_found" | "active"; message: string };

class DestroyConflict extends Error {}

/**
 * Destroy one run workspace for its owner, in one owner scoped
 * transaction. Active runs with a fresh heartbeat refuse. The
 * tombstone is written first with run id, event, actor and time only,
 * never goal or answer content. It lives in usage_record under its
 * own model because agent_run_audit rows cascade delete with the
 * agent_run row, so an audit tombstone there would not survive, and
 * no migration is approved for this slice. The agent_run row and every
 * legacy usage_record envelope for the run are deleted in the same
 * transaction, so the run cannot resurrect from either store. The
 * table delete is conditional on the observed state and heartbeat, so
 * a worker claiming the run at the same moment wins and the destroy
 * rolls back instead of deleting a live run.
 */
export async function destroyRun(
  userId: string,
  runId: string,
  now = new Date(),
): Promise<DestroyRunResult> {
  try {
    return await withUserTransaction(userId, async (tx) => {
      const [tableRow] = await tx
        .select({ envelope: agentRuns.envelope, state: agentRuns.state, heartbeatAt: agentRuns.heartbeatAt })
        .from(agentRuns)
        .where(and(eq(agentRuns.id, runId), eq(agentRuns.userId, userId)))
        .limit(1);
      const legacyRows = await tx
        .select({ metadata: usageRecords.metadata })
        .from(usageRecords)
        .where(and(
          eq(usageRecords.userId, userId),
          eq(usageRecords.provider, RUN_STORE_PROVIDER),
          eq(usageRecords.model, RUN_STORE_MODEL),
          sql`${usageRecords.metadata}->>'runId' = ${runId}`,
        ));
      const envelopes = [
        ...(tableRow ? [parseRunEnvelope(tableRow.envelope)] : []),
        ...legacyRows.map((row) => parseRunEnvelope(row.metadata)),
      ].filter((envelope): envelope is RunEnvelope => envelope !== null);
      if (!tableRow && envelopes.length === 0) {
        return { destroyed: false as const, reason: "not_found" as const, message: "Run not found." };
      }
      const current = latestRuns(envelopes, 1)[0];
      const state = tableRow?.state ?? current?.state ?? "failed";
      const heartbeatAt = tableRow?.heartbeatAt?.toISOString() ?? current?.heartbeatAt ?? now.toISOString();
      const decision = destroyDecision({
        state, heartbeatAt, staleHeartbeatMs: STALE_HEARTBEAT_MS, now,
      });
      if (!decision.ok) {
        return { destroyed: false as const, reason: "active" as const, message: decision.reason };
      }
      await tx.insert(usageRecords).values({
        userId,
        provider: RUN_STORE_PROVIDER,
        model: SANDBOX_TOMBSTONE_MODEL,
        status: "destroyed",
        metadata: {
          kind: "samura_sandbox_tombstone",
          event: "sandbox_destroyed",
          runId,
          actor: "owner",
          destroyedAt: now.toISOString(),
        },
      });
      if (tableRow) {
        const deleted = await tx.delete(agentRuns)
          .where(and(
            eq(agentRuns.id, runId),
            eq(agentRuns.userId, userId),
            eq(agentRuns.state, tableRow.state),
            eq(agentRuns.heartbeatAt, tableRow.heartbeatAt),
          ))
          .returning({ id: agentRuns.id });
        if (deleted.length !== 1) throw new DestroyConflict("run changed during destroy");
      }
      await tx.delete(usageRecords).where(and(
        eq(usageRecords.userId, userId),
        eq(usageRecords.provider, RUN_STORE_PROVIDER),
        eq(usageRecords.model, RUN_STORE_MODEL),
        sql`${usageRecords.metadata}->>'runId' = ${runId}`,
      ));
      return { destroyed: true as const, runId };
    });
  } catch (error) {
    if (error instanceof DestroyConflict) {
      return {
        destroyed: false,
        reason: "active",
        message: "This run changed while destroy was starting, so nothing was deleted. Refresh and try again.",
      };
    }
    throw error;
  }
}
