import { z } from "zod";

/** Read-only tools the agent may run without approval. */
export const READ_TOOLS = ["web_search", "web_fetch", "list_memories", "list_projects", "list_documents", "github_repositories", "vercel_deployments"] as const;
/** Write actions that always need explicit user approval before execution. */
export const WRITE_ACTIONS = ["save_memory", "create_project", "save_document", "create_task"] as const;

export const writeActionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("save_memory"), content: z.string().trim().min(1).max(2000) }).strict(),
  z.object({ type: z.literal("create_project"), name: z.string().trim().min(1).max(120), description: z.string().trim().max(2000).default("") }).strict(),
  z.object({ type: z.literal("save_document"), title: z.string().trim().min(1).max(120), content: z.string().trim().min(1).max(20000) }).strict(),
  z.object({ type: z.literal("create_task"), title: z.string().trim().min(1).max(160), prompt: z.string().trim().min(1).max(2000), intervalMinutes: z.number().int().min(15).max(43200).default(1440) }).strict(),
]);
export type WriteAction = z.infer<typeof writeActionSchema>;

export const agentPlanSchema = z.object({
  steps: z.array(z.object({
    tool: z.enum(READ_TOOLS),
    query: z.string().trim().max(500).optional(),
    why: z.string().trim().max(300).default(""),
  }).strict()).max(4).default([]),
  proposedWrite: writeActionSchema.nullable().default(null),
});
export type AgentPlan = z.infer<typeof agentPlanSchema>;

/** Parse planner LLM output (tolerates code fences / surrounding prose). */
export function parseAgentPlan(raw: string): AgentPlan {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) return { steps: [], proposedWrite: null };
  try {
    const parsed = agentPlanSchema.safeParse(JSON.parse(match[0]));
    if (parsed.success) return parsed.data;
  } catch { /* fall through */ }
  return { steps: [], proposedWrite: null };
}

export function describeWrite(action: WriteAction): string {
  switch (action.type) {
    case "save_memory": return "Save to memory: " + action.content.slice(0, 160);
    case "create_project": return "Create project: " + action.name;
    case "save_document": return "Save document: " + action.title;
    case "create_task": return "Create scheduled task: " + action.title;
  }
}
