import { describe, expect, it } from "vitest";
import { correctionPrompt, isRetryableToolError, RunLifecycle, verifyAnswer } from "./lifecycle";

describe("agent lifecycle", () => {
  it("records checkpoints through delivery", () => {
    let tick = 0;
    const run = new RunLifecycle("run-1", () => new Date(1700000000000 + tick++ * 1000));
    run.move("planning", "2 read steps planned");
    run.move("executing", "Running read tools in parallel");
    run.move("verifying", "Checking answer against evidence");
    run.move("delivered", "Verified and delivered");
    const summary = run.summary();
    expect(summary.state).toBe("delivered");
    expect(summary.checkpoints.map((c) => c.state)).toEqual(["queued", "planning", "executing", "verifying", "delivered"]);
  });

  it("blocks delivery on unclosed code and missing citations", () => {
    const result = verifyAnswer({
      answer: "Here is code\n```ts\nconst x = 1;",
      evidence: ["WEB SEARCH (x):\n fact [1](https://example.com)"],
      sources: [{ title: "Example", url: "https://example.com" }],
      failedTools: [],
    });
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toContain("unclosed code fence");
    expect(result.problems.join(" ")).toContain("no source citation");
  });

  it("requires failed tool disclosure", () => {
    const result = verifyAnswer({
      answer: "Everything looks fine.",
      evidence: ["GITHUB_REPOSITORIES FAILED: GitHub is not connected."],
      sources: [],
      failedTools: ["github_repositories"],
    });
    expect(result.ok).toBe(false);
    expect(result.problems[0]).toContain("does not disclose");
  });

  it("passes a cited complete answer and builds a correction prompt", () => {
    const ok = verifyAnswer({
      answer: "Fact [1](https://example.com). GitHub read failed, so repository state is unknown.",
      evidence: ["WEB SEARCH (x):\n fact"],
      sources: [{ title: "Example", url: "https://example.com" }],
      failedTools: ["github_repositories"],
    });
    expect(ok.ok).toBe(true);
    expect(correctionPrompt("goal", "draft", ["Answer is empty."])).toContain("failed verification");
  });

  it("retries transient failures only", () => {
    expect(isRetryableToolError("GitHub read failed with status 502.")).toBe(true);
    expect(isRetryableToolError("request timed out")).toBe(true);
    expect(isRetryableToolError("GitHub is not connected.")).toBe(false);
    expect(isRetryableToolError("Web search is not configured.")).toBe(false);
  });
});
