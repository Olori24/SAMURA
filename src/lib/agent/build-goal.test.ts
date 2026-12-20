import { describe, expect, it } from "vitest";
import { isBuildGoal } from "./build-goal";
import { verifyAnswer } from "./lifecycle";

const FILES = [
  "Manifest: package.json, src/index.ts, README.md",
  "```json:package.json",
  '{"name":"logistics","scripts":{"start":"node src/index.js","test":"node --test"}}',
  "```",
  "```ts:src/index.ts",
  "export const shipments: string[] = [];",
  "```",
  "```md:README.md",
  "# Logistics. Install: npm install. Run: npm start. Test: npm test.",
  "```",
  "Install with npm install, run with npm start, test with npm test. ".repeat(20),
].join("\n");

describe("build goals", () => {
  it("detects the logistics build goal that delivered empty", () => {
    expect(isBuildGoal("Build me a complete logistics app. Plan it, build complete runnable files, test your work, and deliver the files with run instructions. Do not give me truncated code.")).toBe(true);
    expect(isBuildGoal("What is the latest news today?")).toBe(false);
    expect(isBuildGoal("Remember that I like tea")).toBe(false);
  });

  it("fails verification when a build answer has no files", () => {
    const result = verifyAnswer({ answer: "Here is a plan for your app.", evidence: [], sources: [], failedTools: [], requireFiles: true });
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toContain("complete runnable files");
  });

  it("passes verification when complete files and run instructions exist", () => {
    const result = verifyAnswer({ answer: FILES, evidence: [], sources: [], failedTools: [], requireFiles: true });
    expect(result.ok).toBe(true);
  });
});
