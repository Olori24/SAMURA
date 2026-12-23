import { duplicateDeclaredPaths, extractCodeFiles, hasContinuationPromise, hasUnclosedCodeFence, missingPromisedFiles, missingReferencedFiles, readmeNeedsLocalServer } from "@/lib/ai/complete-output";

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
    const allFiles = extractCodeFiles(answer);
    // Only labelled fences count. A manifest tree or an unlabelled
    // snippet is not a delivered file: run 3168f93b promised 13
    // files, delivered 3, and passed on a count of 3 plus its tree.
    const completeFiles = allFiles.filter((file) => file.complete && file.declared);
    if (completeFiles.length < 3) {
      problems.push("Build goal delivered " + completeFiles.length + " complete runnable files; at least 3 complete files (manifest or config, application code, README with run instructions) are required, one file per code fence labelled with its exact path.");
    }
    // Three config files are not an app. A delivered build must carry
    // real application code and a README, or Bolaji opens files that
    // cannot run. Trivial one line stubs do not count as code.
    const appCode = completeFiles.filter((file) =>
      /\.[cm]?[tj]sx?$|\.(?:py|rb|go|rs|java|kt|php|html)$/i.test(file.path) &&
      file.content.trim().length >= 30);
    if (appCode.length === 0) {
      problems.push("Build goal delivered no application code file with real content; config and schema alone cannot run. Deliver the entry point and application code complete.");
    }
    if (!completeFiles.some((file) => /(?:^|\/)README(?:\.[a-z]+)?$/i.test(file.path))) {
      problems.push("Build goal delivered no README file; a README.md with exact install, run and test instructions is required.");
    }
    const missing = [...missingPromisedFiles(answer, allFiles), ...missingReferencedFiles(answer, allFiles)]
      .filter((path, index, all) => all.indexOf(path) === index);
    if (missing.length > 0) {
      const shown = missing.slice(0, 8).join(", ");
      const rest = missing.length > 8 ? " and " + (missing.length - 8) + " more" : "";
      problems.push(("Build manifest or delivered code references " + missing.length + " file(s) that were not delivered: " + shown + rest + ". Deliver every promised and referenced file complete, or shrink the manifest to only the files delivered.").slice(0, 480));
    }
    if (hasContinuationPromise(answer)) {
      problems.push("Build answer stops by promising a next chunk instead of delivering every file now.");
    }
    const duplicates = duplicateDeclaredPaths(answer);
    if (duplicates.length > 0) {
      problems.push("Build answer delivers the same file more than once: " + [...new Set(duplicates)].slice(0, 6).join(", ") + ".");
    }
    if (readmeNeedsLocalServer(completeFiles)) {
      problems.push("README run instruction is unreliable for browser ES modules: it must start a local server, for example python3 -m http.server 8000, then open http://localhost:8000. Never tell the user to open index.html directly or use a file:// URL, because module imports fail there.");
    }
    const placeholder = completeFiles.find((file) => /\b(TODO|FIXME|placeholder|not implemented|rest of (?:the )?code|your code here)\b/i.test(file.content));
    if (placeholder) {
      problems.push("Delivered file " + placeholder.path + " contains a placeholder or unfinished marker, so it is not complete runnable code.");
    }
    for (const file of completeFiles) {
      if (/(?:^|\/)package\.json$/.test(file.path)) {
        try { JSON.parse(file.content); } catch {
          problems.push("Delivered package.json is not valid JSON, so the app cannot install or run.");
        }
      }
    }
    // Instructions must be real commands in prose or the README, not
    // the words install, run or test appearing inside code or scripts.
    const prose = answer.replace(/```[\s\S]*?(?:```|$)/g, " ");
    const readme = completeFiles.find((file) => /(?:^|\/)README(?:\.[a-z]+)?$/i.test(file.path));
    const instructionText = prose + "\n" + (readme?.content ?? "");
    if (!/\b(npm|pnpm|yarn|bun|pip|python3?|node|docker|cargo|go run)\b[^\n]{0,80}\b(install|run|start|test|dev|serve)\b|\b(install|run|start|test)\b[^\n]{0,80}\b(npm|pnpm|yarn|bun|pip|python3?|node|docker|cargo)\b/i.test(instructionText)) {
      problems.push("Build answer carries no exact install, run or test instructions in prose or a README.");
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
    "Rewrite the complete answer fixing every problem. Keep inline citations like [1](<url>) from the evidence. Disclose any failed tool plainly. Close every code fence. Do not fabricate. If this is a build goal, deliver the complete runnable application now: file manifest first as plain bullets, never inside a code fence and never counted as a delivered file, then every file in full, one file per code fence labelled with its exact path like ```tsx:src/app/page.tsx, including package and config files, schema, error handling and tests, ending with exact install, run and test instructions. If the build uses browser ES modules, the README must start a local server, for example python3 -m http.server 8000, then open http://localhost:8000, and must never say open index.html directly or use a file:// URL. The manifest is a contract: promise only files you deliver in full in this answer, shrink the scope to a smaller complete app rather than promising files you do not deliver, and never end by promising a next chunk. A plan, outline or truncated dump fails.",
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
