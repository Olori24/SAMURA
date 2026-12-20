import "server-only";
import { executeAgentRun } from "./execute-run";
import {
  auditRunEvent, claimRun, discoverClaimableRunIds, persistRun,
} from "./run-persistence";
import { advanceRun } from "./run-store";

/**
 * Background agent worker. Discovers claimable runs across users under
 * the cron discovery policy, claims each atomically, then executes it
 * owner scoped with the same tools and approval gates as an owner run.
 * Gated actions stop at needs_approval; the worker never executes a
 * write, publish, deploy, delete, spend or external communication.
 * Failures persist as blocked with retry backoff, capped at 3 attempts
 * by the claim predicate. Secrets are never logged; results carry run
 * ids and states only.
 */
export type WorkerResult = {
  runId: string;
  status: string;
  attempt?: number;
  recovery?: boolean;
};

export async function processAgentRunById(runId: string): Promise<WorkerResult> {
  const claimed = await claimRun({ runId });
  if (!claimed) return { runId, status: "skipped" };
  const envelope = advanceRun(claimed.envelope, {
    state: "planning",
    attempt: claimed.attempt,
    error: null,
    detail: claimed.recovery
      ? "Background worker recovered a stale run, attempt " + claimed.attempt
      : "Background worker claimed the run, attempt " + claimed.attempt,
  });
  await persistRun(claimed.userId, envelope, {
    actor: "worker",
    claimToken: claimed.claimToken,
    detail: claimed.recovery ? "Worker recovery claim" : "Worker claim",
  }).catch(() => {});
  await auditRunEvent({
    userId: claimed.userId,
    runId,
    event: claimed.recovery ? "worker_recovery_claim" : "worker_claim",
    state: "planning",
    actor: "worker",
    detail: "Attempt " + claimed.attempt,
  }).catch(() => {});
  try {
    const result = await executeAgentRun({
      userId: claimed.userId,
      envelope,
      actor: "worker",
      claimToken: claimed.claimToken,
    });
    return {
      runId,
      status: result.run?.state ?? result.status,
      attempt: claimed.attempt,
      recovery: claimed.recovery,
    };
  } catch {
    const blocked = advanceRun(envelope, {
      state: "blocked",
      detail: "Background worker execution failed; retry follows backoff",
      error: "Background worker execution failed. Retry follows backoff up to 3 attempts.",
    });
    await persistRun(claimed.userId, blocked, {
      actor: "worker",
      detail: "Worker execution failed",
    }).catch(() => {});
    return { runId, status: "blocked", attempt: claimed.attempt, recovery: claimed.recovery };
  }
}

/** Drain up to limit claimable runs, oldest first, one at a time. */
export async function processAgentQueue(limit = 3): Promise<{
  discovered: number;
  results: WorkerResult[];
}> {
  const ids = await discoverClaimableRunIds(limit);
  const results: WorkerResult[] = [];
  for (const id of ids) {
    results.push(await processAgentRunById(id));
  }
  return { discovered: ids.length, results };
}
