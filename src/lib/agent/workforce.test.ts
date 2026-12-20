import { describe, expect, it } from "vitest";
import {
  assertSpecialistPermission, makeHandoff, roleForTool, workforceBriefing, workforceReport,
} from "./workforce";

describe("workforce coordination", () => {
  it("maps tools to specialist roles", () => {
    expect(roleForTool("web_search")).toBe("researcher");
    expect(roleForTool("web_fetch")).toBe("browser_operator");
    expect(roleForTool("list_documents")).toBe("workspace_analyst");
    expect(roleForTool("github_repositories")).toBe("developer");
    expect(roleForTool("vercel_deployments")).toBe("operations");
  });

  it("specialists can never change configuration, spend, deploy or write", () => {
    for (const action of ["change_configuration", "change_permissions", "manage_secrets", "spend", "deploy", "publish", "delete", "write"]) {
      expect(() => assertSpecialistPermission("developer", action)).toThrow(/may not/);
    }
    expect(() => assertSpecialistPermission("researcher", "read")).not.toThrow();
  });

  it("partial failure is a conflict the synthesis must disclose", () => {
    const report = workforceReport([
      makeHandoff("web_search", true, "3 sources cited"),
      makeHandoff("github_repositories", false, "GitHub is not connected"),
    ]);
    expect(report.succeeded).toBe(1);
    expect(report.failed).toBe(1);
    expect(report.conflicts.join(" ")).toContain("Partial evidence");
    expect(workforceBriefing(report)).toContain("Conflicts to disclose");
  });

  it("total failure and duplicate delegation are flagged", () => {
    const report = workforceReport([
      makeHandoff("web_search", false, "not configured"),
      makeHandoff("web_search", false, "not configured"),
    ]);
    expect(report.conflicts.join(" ")).toContain("Every specialist failed");
    expect(report.conflicts.join(" ")).toContain("Duplicate delegation");
  });
});
