import { describe, expect, it } from "vitest";
import { runArtifacts, workforceMetrics } from "./run-insights";

describe("workforce metrics", () => {
  it("aggregates role, duration, evidence and failures from stored run data", () => {
    const metrics = workforceMetrics({
      checkpoints: [
        { state: "queued", at: "2026-12-21T07:00:00.000Z", detail: "queued" },
        { state: "delivered", at: "2026-12-21T07:02:30.000Z", detail: "done" },
      ],
      handoffs: [
        { role: "researcher", tool: "web_search", ok: true, detail: "3 sources" },
        { role: "developer", tool: "github_repositories", ok: false, detail: "not connected" },
        { role: "researcher", tool: "web_search", ok: true, detail: "again" },
      ],
      browserEvidence: [{ finalUrl: "https://example.com", title: "Example", status: 200, fetchedAt: "2026-12-21T07:01:00.000Z" }],
    });
    expect(metrics.totalHandoffs).toBe(3);
    expect(metrics.succeeded).toBe(2);
    expect(metrics.failed).toBe(1);
    expect(metrics.successRatePercent).toBe(67);
    expect(metrics.durationSeconds).toBe(150);
    expect(metrics.evidenceCount).toBe(1);
    expect(metrics.roles.find((role) => role.role === "researcher")?.tools).toEqual(["web_search"]);
  });

  it("stays honest when no handoffs or timing exist", () => {
    const metrics = workforceMetrics({});
    expect(metrics.successRatePercent).toBeNull();
    expect(metrics.durationSeconds).toBeNull();
    expect(metrics.roles).toEqual([]);
  });
});

describe("run artifacts", () => {
  it("lists complete files, incomplete fragments, sources and evidence once", () => {
    const answer = [
      "```tsx:src/app/page.tsx",
      "export default function Page() { return null; }",
      "```",
      "```ts:src/lib/broken.ts",
      "export const broken =",
    ].join("\n");
    const artifacts = runArtifacts({
      answer,
      sources: [{ title: "Example", url: "https://example.com" }],
      browserEvidence: [{ finalUrl: "https://example.com", title: "Example", status: 200, fetchedAt: "2026-12-21T07:01:00.000Z" }],
    });
    expect(artifacts.map((artifact) => artifact.kind)).toEqual(["file", "incomplete_file", "source"]);
    expect(artifacts[0].label).toBe("src/app/page.tsx");
    expect(artifacts[1].detail).toContain("not runnable");
  });
});
