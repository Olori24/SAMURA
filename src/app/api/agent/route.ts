import { after, NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { checkDistributedRateLimit } from "@/lib/distributed-rate-limit";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { parseBoundedJson } from "@/lib/parse-bounded-json";
import { describeWrite, writeActionSchema } from "@/lib/agent/plan";
import { advanceRun, newRunEnvelope, resumeDecision, runSummary, type RunEnvelope } from "@/lib/agent/run-store";
import { auditRunEvent, claimRun, loadRun, persistRun } from "@/lib/agent/run-persistence";
import { executeAgentRun, executeApprovedWrite } from "@/lib/agent/execute-run";
import { processAgentRunById } from "@/lib/agent/worker";

export const runtime = "nodejs";
export const maxDuration = 300;
const noStore = { "Cache-Control": "no-store" };

const requestSchema = z.union([
  z.object({ goal: z.string().trim().min(3).max(50000), queueOnly: z.boolean().optional() }).strict(),
  z.object({ resumeRunId: z.string().uuid() }).strict(),
  z.object({ approvedAction: writeActionSchema, runId: z.string().uuid().optional() }).strict(),
]);

export async function POST(request: Request) {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, headers: noStore });
  const session = await getSession().catch(() => null);
  const user = session?.user;
  if (!user) return NextResponse.json({ error: "Please sign in to use the agent." }, { status: 401, headers: noStore });
  const limit = await checkDistributedRateLimit("agent:" + user.id, 5, 60_000);
  if (limit.unavailable) return NextResponse.json({ error: "Agent is temporarily unavailable." }, { status: 503, headers: noStore });
  if (!limit.allowed) return NextResponse.json({ error: "Agent limit reached. Try again in a minute." }, { status: 429, headers: noStore });
  const body = await parseBoundedJson(request, 32_768);
  if (!body.ok) return NextResponse.json({ error: "Invalid request." }, { status: 400, headers: noStore });
  const parsed = requestSchema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Provide a goal (3-2000 chars) or an approved action." }, { status: 400, headers: noStore });

  // Approval gate: writes only execute when the owner explicitly
  // approves the exact action. The background worker never does this.
  if ("approvedAction" in parsed.data) {
    try {
      const result = await executeApprovedWrite(user.id, parsed.data.approvedAction);
      if (parsed.data.runId) {
        const stored = await loadRun(user.id, parsed.data.runId).catch(() => null);
        if (stored && stored.state === "needs_approval") {
          const delivered = advanceRun(stored, {
            state: "delivered",
            detail: "Owner approved and executed: " + describeWrite(parsed.data.approvedAction),
            proposedAction: null,
            error: null,
          });
          await persistRun(user.id, delivered, { actor: "owner", detail: "Owner approval executed" }).catch(() => {});
        }
        await auditRunEvent({
          userId: user.id,
          runId: parsed.data.runId,
          event: "owner_approval_executed",
          state: "delivered",
          actor: "owner",
          detail: describeWrite(parsed.data.approvedAction),
        }).catch(() => {});
      }
      return NextResponse.json({ status: "done", executed: describeWrite(parsed.data.approvedAction), id: result.id }, { headers: noStore });
    } catch {
      return NextResponse.json({ error: "Approved action could not be executed." }, { status: 502, headers: noStore });
    }
  }

  // Durable queue on agent_run. queueOnly persists a queued run and
  // starts the background worker after the response, so the owner does
  // not wait. Cron discovery is the durable backstop if that start is
  // lost. Resume claims atomically so owner and worker cannot double run.
  let envelope: RunEnvelope;
  if ("resumeRunId" in parsed.data) {
    const stored = await loadRun(user.id, parsed.data.resumeRunId).catch(() => null);
    if (!stored) return NextResponse.json({ error: "That run was not found in your history." }, { status: 404, headers: noStore });
    const decision = resumeDecision(stored);
    if (!decision.ok) return NextResponse.json({ error: decision.reason, run: runSummary(stored) }, { status: 409, headers: noStore });
    const claimed = await claimRun({ runId: stored.runId, userId: user.id });
    if (claimed) {
      envelope = advanceRun(claimed.envelope, {
        state: "planning", attempt: claimed.attempt, error: null,
        detail: "Resumed by owner, attempt " + claimed.attempt,
      });
      const result = await executeAgentRun({ userId: user.id, envelope, actor: "owner", claimToken: claimed.claimToken });
      return NextResponse.json(result, { status: result.httpStatus, headers: noStore });
    }
    // Legacy envelope only, pre-migration: run owner scoped as before.
    envelope = advanceRun(stored, {
      state: "queued", attempt: decision.attempt, error: null,
      detail: "Resumed by owner, attempt " + decision.attempt,
    });
  } else {
    envelope = newRunEnvelope({ runId: crypto.randomUUID(), goal: parsed.data.goal });
    try { await persistRun(user.id, envelope, { actor: "owner", detail: "Objective received and queued" }); } catch {
      return NextResponse.json({ error: "The run could not be queued. Try again shortly." }, { status: 503, headers: noStore });
    }
    if (parsed.data.queueOnly) {
      const runId = envelope.runId;
      after(async () => {
        await processAgentRunById(runId).catch(() => {});
      });
      return NextResponse.json({ status: "queued", run: runSummary(envelope) }, { headers: noStore });
    }
    const claimed = await claimRun({ runId: envelope.runId, userId: user.id });
    if (claimed) {
      const claimedEnvelope = advanceRun(claimed.envelope, {
        state: "planning", attempt: claimed.attempt, error: null,
        detail: "Started by owner, attempt " + claimed.attempt,
      });
      const result = await executeAgentRun({ userId: user.id, envelope: claimedEnvelope, actor: "owner", claimToken: claimed.claimToken });
      return NextResponse.json(result, { status: result.httpStatus, headers: noStore });
    }
  }
  const result = await executeAgentRun({ userId: user.id, envelope, actor: "owner" });
  return NextResponse.json(result, { status: result.httpStatus, headers: noStore });
}
