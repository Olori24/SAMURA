import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/session";
import { checkDistributedRateLimit } from "@/lib/distributed-rate-limit";
import { parseBoundedJson } from "@/lib/parse-bounded-json";
import { mcpCall } from "@/lib/connectors/mcp";
export const runtime = "nodejs";
const schema = z.object({
  serverUrl: z.string().url().max(500),
  token: z.string().max(2000).optional(),
  action: z.enum(["list_tools", "call_tool"]),
  toolName: z.string().max(200).optional(),
  arguments: z.record(z.string(), z.unknown()).optional(),
});
export async function POST(request: Request) {
  const session = await getSession().catch(() => null);
  if (!session?.user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  const rate = await checkDistributedRateLimit("mcp:" + session.user.id, 20, 60_000);
  if (!rate.allowed) return NextResponse.json({ error: "MCP limit reached. Try again shortly." }, { status: 429 });
  const body = await parseBoundedJson(request, 32_000);
  if (!body.ok) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  const parsed = schema.safeParse(body.value);
  if (!parsed.success) return NextResponse.json({ error: "Invalid MCP request." }, { status: 400 });
  try {
    const result = parsed.data.action === "list_tools"
      ? await mcpCall(parsed.data.serverUrl, parsed.data.token, "tools/list", {})
      : await mcpCall(parsed.data.serverUrl, parsed.data.token, "tools/call", { name: parsed.data.toolName, arguments: parsed.data.arguments ?? {} });
    return NextResponse.json({ result }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "MCP call failed." }, { status: 502 });
  }
}
