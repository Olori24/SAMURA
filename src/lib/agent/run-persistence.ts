import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { usageRecords } from "@/db/schema";
import { withUserTransaction } from "@/db/user-transaction";
import {
  latestRuns, parseRunEnvelope, RUN_STORE_MODEL, RUN_STORE_PROVIDER, type RunEnvelope,
} from "./run-store";

/**
 * Append one immutable run envelope to the existing usage_record
 * table. Owner scoped through withUserTransaction, so row level
 * security applies exactly as it does for chat usage rows. A failed
 * persist must never fail the run itself, so callers catch.
 */
export async function persistRun(userId: string, envelope: RunEnvelope): Promise<void> {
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

async function loadEnvelopes(userId: string, limit: number): Promise<RunEnvelope[]> {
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

/** Recent runs, latest envelope per run, newest first. */
export async function listRuns(userId: string, limit = 20): Promise<RunEnvelope[]> {
  return latestRuns(await loadEnvelopes(userId, 400), limit);
}

/** One run by id, owner scoped. Null when absent or not owned. */
export async function loadRun(userId: string, runId: string): Promise<RunEnvelope | null> {
  const envelopes = await loadEnvelopes(userId, 400);
  return latestRuns(envelopes.filter((e) => e.runId === runId), 1)[0] ?? null;
}
