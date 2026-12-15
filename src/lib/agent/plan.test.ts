import { describe, expect, it } from "vitest";
import { parseAgentPlan, describeWrite, writeActionSchema } from "./plan";

describe("agent plan parsing", () => {
  it("parses a fenced planner response with read steps and a gated write", () => {
    const plan = parseAgentPlan("```json\n{\"steps\":[{\"tool\":\"web_search\",\"query\":\"latest AI news\",\"why\":\"current facts\"}],\"proposedWrite\":{\"type\":\"save_memory\",\"content\":\"User likes concise reports\"}}\n```");
    expect(plan.steps).toHaveLength(1);
    expect(plan.steps[0].tool).toBe("web_search");
    expect(plan.proposedWrite?.type).toBe("save_memory");
  });
  it("rejects unknown tools and unsafe writes by falling back to empty plan", () => {
    expect(parseAgentPlan("{\"steps\":[{\"tool\":\"delete_account\"}]}").steps).toEqual([]);
    expect(writeActionSchema.safeParse({ type: "save_memory", content: "" }).success).toBe(false);
  });
  it("describes writes for the approval gate", () => {
    expect(describeWrite({ type: "create_project", name: "Komos", description: "" })).toContain("Komos");
  });
});
