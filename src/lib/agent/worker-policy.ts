import { MAX_RUN_ATTEMPTS, STALE_HEARTBEAT_MS, type RunEnvelope } from "./run-store";

/**
 * Background worker claim policy, mirrored by the atomic claim UPDATE in
 * run-persistence. Keeping the decision pure makes claim, idempotency
 * and recovery testable without a database.
 *
 * Claimable:
 * - queued runs whose retry time has arrived, same attempt.
 * - blocked or failed runs past backoff, next attempt, cap 3.
 * - active runs with a stale heartbeat (worker died, deploy, timeout),
 *   next attempt, cap 3. Fresh active runs are never double claimed.
 * Never claimable: delivered, needs_approval, exhausted attempts, or
 * runs still inside retry backoff.
 */
export type ClaimDecision =
  | { claimable: true; attempt: number; recovery: boolean }
  | { claimable: false; reason: string };

const ACTIVE = ["planning", "executing", "verifying", "correcting"];

export function claimDecision(
  run: Pick<RunEnvelope, "state" | "attempt" | "heartbeatAt" | "nextRetryAt">,
  now = new Date(),
): ClaimDecision {
  if (run.state === "delivered") return { claimable: false, reason: "delivered" };
  if (run.state === "needs_approval") return { claimable: false, reason: "needs_approval" };
  if (run.nextRetryAt && Date.parse(run.nextRetryAt) > now.getTime() && run.state !== "queued") {
    return { claimable: false, reason: "backoff" };
  }
  if (run.state === "queued") {
    if (run.nextRetryAt && Date.parse(run.nextRetryAt) > now.getTime()) {
      return { claimable: false, reason: "backoff" };
    }
    return { claimable: true, attempt: run.attempt, recovery: false };
  }
  if (ACTIVE.includes(run.state)) {
    const heartbeat = Date.parse(run.heartbeatAt);
    const stale = Number.isNaN(heartbeat) || now.getTime() - heartbeat > STALE_HEARTBEAT_MS;
    if (!stale) return { claimable: false, reason: "active_fresh_heartbeat" };
    if (run.attempt >= MAX_RUN_ATTEMPTS) return { claimable: false, reason: "attempts_exhausted" };
    return { claimable: true, attempt: run.attempt + 1, recovery: true };
  }
  // blocked or failed
  if (run.attempt >= MAX_RUN_ATTEMPTS) return { claimable: false, reason: "attempts_exhausted" };
  return { claimable: true, attempt: run.attempt + 1, recovery: false };
}

/**
 * SQL predicate mirroring claimDecision, used inside the atomic claim
 * UPDATE so two workers racing the same row produce exactly one winner.
 * The stale interval and attempt cap come from the same constants.
 */
export function claimPredicateSql(nowIso: string): {
  staleBeforeIso: string;
  maxAttempts: number;
  nowIso: string;
} {
  const now = Date.parse(nowIso);
  return {
    staleBeforeIso: new Date(now - STALE_HEARTBEAT_MS).toISOString(),
    maxAttempts: MAX_RUN_ATTEMPTS,
    nowIso,
  };
}
