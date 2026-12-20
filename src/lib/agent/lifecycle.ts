import { extractCodeFiles, hasUnclosedCodeFence } from "@/lib/ai/complete-output";

/**
 * SAMURA agent lifecycle: objective, planning, decomposition, parallel
 * execution, verification, correction, delivery. Every run carries
 * checkpoints so the user sees exactly where work stands, what evidence
 * backs it, and where approval blocks progress.
 */
export const AGENT_STATES = [
  "queued",
  "planning",
  "executing",
  "verifying",
  "correcting",
  "blocked",
  "needs_approval",
  "delivered",
  "failed",
] as const;
export type AgentState = (typeof AGENT_STATES)[number];

export type Checkpoint = {
  state: AgentState;
  at: string;
  detail: string;
};

export class RunLifecycle {
  readonly runId: string;
  readonly startedAt: string;
  state: AgentState = "queued";
  checkpoints: Checkpoint[] = [];

  constructor(runId: string, now: () => Date = () => new Date()) {
    this.runId = runId;
    this.startedAt = now().toISOString();
    this.now = now;
    this.checkpoints.push({ state: "queued", at: this.startedAt, detail: "Objective received" });
  }

  private now: () => Date;

  move(state: AgentState, detail: string) {
    this.state = state;
    this.checkpoints.push({ state, at: this.now().toISOString(), detail });
  }

  summary() {
    return {
      runId: this.runId,
      state: this.state,
      startedAt: this.startedAt,
      finishedAt: this.now().toISOString(),
      checkpoints: this.checkpoints,
    };
  }
}

export type Verification = {
  ok: boolean;
  problems: string[];
};

/**
 * Verify a synthesized answer against its evidence before delivery.
 * Catches empty answers, unclosed code fences, missing citations when
 * web evidence exists, and answers that ignore a failed tool.
 */
export function verifyAnswer(input: {
  answer: string;
  evidence: string[];
  sources: Array<{ title: string; url: string }>;
  failedTools: string[];
  /** Build goals must deliver real files, never a plan or empty shell. */
  requireFiles?: boolean;
}): Verification {
  const problems: string[] = [];
  const answer = input.answer.trim();
  if (!answer) problems.push("Answer is empty.");
  if (input.requireFiles) {
    const completeFiles = extractCodeFiles(answer).filter((file) => file.complete);
    if (completeFiles.length < 3) {
      problems.push("Build goal delivered " + completeFiles.length + " complete runnable files; at least 3 complete files (manifest or config, application code, README with run instructions) are required, one file per code fence labelled with its exact path.");
    }
    if (!/\b(install|run|start|test)\b/i.test(answer)) {
      problems.push("Build answer carries no install, run or test instructions.");
    }
  }
  if (answer && hasUnclosedCodeFence(answer)) problems.push("Answer contains an unclosed code fence, so code is incomplete.");
  const usedWeb = input.evidence.some((item) => item.startsWith("WEB SEARCH") || item.startsWith("WEB PAGE"));
  if (usedWeb && input.sources.length > 0 && !/\]\(https?:\/\//.test(answer)) {
    problems.push("Web evidence was used but the answer carries no source citation.");
  }
  for (const tool of input.failedTools) {
    const label = tool.replace(/_/g, " ");
    if (answer && !answer.toLowerCase().includes(label.split(" ")[0])) {
      problems.push("Tool " + tool + " failed but the answer does not disclose it.");
    }
  }
  return { ok: problems.length === 0, problems };
}

export function correctionPrompt(goal: string, answer: string, problems: string[]): string {
  return [
    "Goal: " + goal,
    "",
    "Your previous answer failed verification:",
    ...problems.map((problem) => "- " + problem),
    "",
    "Rewrite the complete answer fixing every problem. Keep inline citations like [1](<url>) from the evidence. Disclose any failed tool plainly. Close every code fence. Do not fabricate. If this is a build goal, deliver the complete runnable application now: file manifest first, then every file in full, one file per code fence labelled with its exact path like ```tsx:src/app/page.tsx, including package and config files, schema, error handling and tests, ending with exact install, run and test instructions. A plan, outline or truncated dump fails.",
    "",
    "Previous answer:",
    answer.slice(0, 12000),
  ].join("\n");
}

/** Transient failures worth one retry; config and auth failures are not. */
export function isRetryableToolError(message: string): boolean {
  if (/not configured|not connected|expired|authorization/i.test(message)) return false;
  return /timeout|timed out|status 5\d\d|fetch failed|network|temporarily/i.test(message);
}
