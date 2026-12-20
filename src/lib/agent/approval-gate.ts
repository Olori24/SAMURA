import type { WriteAction } from "./plan";

/**
 * Approval gates for agent work. Read tools run freely. Anything that
 * writes, publishes, deploys, deletes, spends, or contacts people
 * externally stops at needs_approval and is never executed by the
 * background worker. Only an explicit owner approval of the exact
 * proposed action may execute a write, and only the four known write
 * types have an executor at all. Publish, deploy, delete, spend and
 * external communication have no executor in SAMURA, so approval can
 * never silently turn into one of those actions.
 */
export const GATED_CATEGORIES = [
  "write",
  "publish",
  "deploy",
  "delete",
  "spend",
  "external_communication",
] as const;
export type GatedCategory = (typeof GATED_CATEGORIES)[number];

const CATEGORY_PATTERNS: Array<{ category: GatedCategory; pattern: RegExp }> = [
  { category: "publish", pattern: /\b(publish|post (?:it|this|to)|tweet|announce publicly|go live)\b/i },
  { category: "deploy", pattern: /\b(deploy|release to production|ship to production|merge (?:the|this) (?:pr|pull request))\b/i },
  { category: "delete", pattern: /\b(delete|remove permanently|drop (?:the|this) (?:table|database|record)|wipe)\b/i },
  { category: "spend", pattern: /\b(spend|pay|purchase|buy|subscribe|charge|invoice (?:them|the client))\b/i },
  { category: "external_communication", pattern: /\b(send (?:an? )?(?:email|message|dm)|email (?:them|him|her|the)|message (?:them|him|her|the)|reply to (?:them|the)|contact (?:them|the))\b/i },
  { category: "write", pattern: /\b(save|create|remember|schedule|update|edit|write to)\b/i },
];

/** Gated categories a goal asks for, in gate order, no duplicates. */
export function gatedCategoriesForGoal(goal: string): GatedCategory[] {
  const found: GatedCategory[] = [];
  for (const { category, pattern } of CATEGORY_PATTERNS) {
    if (pattern.test(goal) && !found.includes(category)) found.push(category);
  }
  return found;
}

export type ApprovalDecision =
  | { gated: false }
  | { gated: true; categories: GatedCategory[]; reason: string };

/**
 * Decide whether a finished plan may deliver or must stop for approval.
 * A proposed write always gates. A goal that asks for a gated category
 * gates even when the planner proposed no write, so a planner miss can
 * never let publish, deploy, delete, spend or external contact slip
 * through as a delivered result.
 */
export function approvalDecision(input: {
  goal: string;
  proposedWrite: WriteAction | null;
  /** Build goals deliver files in the answer; that creation is the
   * deliverable, not an account write. Other gates still apply. */
  buildDelivery?: boolean;
}): ApprovalDecision {
  let categories = gatedCategoriesForGoal(input.goal);
  if (input.buildDelivery && !input.proposedWrite) {
    categories = categories.filter((c) => c !== "write");
  }
  if (input.proposedWrite && !categories.includes("write")) categories.unshift("write");
  if (categories.length === 0) return { gated: false };
  return {
    gated: true,
    categories,
    reason:
      "Approval required before: " + categories.map((c) => c.replace(/_/g, " ")).join(", ") +
      ". The background worker never executes gated actions.",
  };
}

/** True only for the exact write types the owner approval route can run. */
export function isExecutableWrite(action: unknown): action is WriteAction {
  if (!action || typeof action !== "object") return false;
  const type = (action as { type?: unknown }).type;
  return type === "save_memory" || type === "create_project" ||
    type === "save_document" || type === "create_task";
}
