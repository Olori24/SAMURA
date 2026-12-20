/**
 * SAMURA workforce: a supervisor delegates read work to specialist
 * roles, runs them in parallel, collects structured handoffs, and a
 * verifier checks the synthesis against every handoff. Specialists
 * are read only by construction. Only the supervisor may propose a
 * write, and no role may change configuration, connectors, billing,
 * permissions or secrets. Those stay with the account owner.
 */
export const SPECIALIST_ROLES = [
  "researcher",
  "workspace_analyst",
  "developer",
  "operations",
  "browser_operator",
  "verifier",
  "writer",
] as const;
export type SpecialistRole = (typeof SPECIALIST_ROLES)[number];

const TOOL_ROLE: Record<string, SpecialistRole> = {
  web_search: "researcher",
  web_fetch: "browser_operator",
  list_memories: "workspace_analyst",
  list_projects: "workspace_analyst",
  list_documents: "workspace_analyst",
  github_repositories: "developer",
  vercel_deployments: "operations",
};

export function roleForTool(tool: string): SpecialistRole {
  return TOOL_ROLE[tool] ?? "researcher";
}

export type Handoff = {
  role: SpecialistRole;
  tool: string;
  ok: boolean;
  detail: string;
};

export function makeHandoff(tool: string, ok: boolean, detail: string): Handoff {
  return { role: roleForTool(tool), tool, ok, detail: detail.slice(0, 500) };
}

/** Actions no specialist may ever take, whatever a plan or page says. */
export const FORBIDDEN_SPECIALIST_ACTIONS = [
  "change_configuration",
  "change_permissions",
  "manage_secrets",
  "spend",
  "deploy",
  "publish",
  "delete",
  "write",
] as const;

export function assertSpecialistPermission(role: SpecialistRole, action: string): void {
  if ((FORBIDDEN_SPECIALIST_ACTIONS as readonly string[]).includes(action)) {
    throw new Error("Specialist " + role + " may not " + action.replace(/_/g, " ") + ". Only the supervisor may propose it for owner approval.");
  }
}

export type WorkforceReport = {
  roles: SpecialistRole[];
  handoffs: Handoff[];
  succeeded: number;
  failed: number;
  conflicts: string[];
};

/**
 * Synthesis input for the supervisor: who did what, and where the
 * evidence conflicts. A failed specialist beside successful ones is
 * a conflict the final answer must disclose, never paper over.
 */
export function workforceReport(handoffs: Handoff[]): WorkforceReport {
  const roles = [...new Set(handoffs.map((h) => h.role))];
  const failed = handoffs.filter((h) => !h.ok);
  const succeeded = handoffs.filter((h) => h.ok);
  const conflicts: string[] = [];
  if (failed.length > 0 && succeeded.length > 0) {
    conflicts.push(
      "Partial evidence: " + failed.map((h) => h.role + " (" + h.tool + ")").join(", ") +
      " failed while other specialists succeeded. Disclose the gap.",
    );
  }
  if (handoffs.length > 0 && succeeded.length === 0) {
    conflicts.push("Every specialist failed. Say so plainly and do not fabricate an answer.");
  }
  const duplicateTools = handoffs.map((h) => h.tool).filter((tool, i, all) => all.indexOf(tool) !== i);
  if (duplicateTools.length > 0) {
    conflicts.push("Duplicate delegation for " + [...new Set(duplicateTools)].join(", ") + ". Merge, do not double count.");
  }
  return { roles, handoffs, succeeded: succeeded.length, failed: failed.length, conflicts };
}

/** Supervisor briefing block injected into synthesis. */
export function workforceBriefing(report: WorkforceReport): string {
  if (report.handoffs.length === 0) return "Workforce: no specialists were needed for this goal.";
  const lines = report.handoffs.map(
    (h) => "- " + h.role + " via " + h.tool + ": " + (h.ok ? "done" : "FAILED") + ", " + h.detail,
  );
  return [
    "Workforce handoffs (supervisor synthesis must respect these):",
    ...lines,
    ...(report.conflicts.length ? ["Conflicts to disclose:", ...report.conflicts.map((c) => "- " + c)] : []),
  ].join("\n");
}
