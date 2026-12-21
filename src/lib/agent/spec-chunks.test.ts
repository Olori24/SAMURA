import { describe, expect, it } from "vitest";
import { chunkSpec, specBrief } from "./spec-chunks";
describe("spec chunks", () => {
  it("preserves a 50000 char prompt in full", () => {
    const goal = ("Build the plan. ".repeat(3200)).slice(0, 50000);
    const chunks = chunkSpec(goal);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.join(" ").replace(/\s+/g, " ")).toContain("Build the plan.");
    expect(specBrief(goal)).toContain("SPEC PART 1 OF");
    expect(specBrief(goal).length).toBeGreaterThan(goal.length);
  });
  it("leaves short goals unchanged", () => { expect(specBrief("Build app")).toBe("Build app"); });
});
