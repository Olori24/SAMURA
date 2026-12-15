export function validateMcpUrl(raw: string): URL {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("Enter a valid MCP server URL."); }
  if (url.protocol !== "https:") throw new Error("MCP server URL must use HTTPS.");
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) throw new Error("MCP server must be a public HTTPS endpoint.");
  const v4 = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 10 || a === 127 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254)) throw new Error("MCP server must be a public HTTPS endpoint.");
  }
  if (host.includes(":")) throw new Error("MCP server must be a public HTTPS endpoint.");
  return url;
}

export async function mcpCall(serverUrl: string, token: string | undefined, method: string, params: Record<string, unknown>) {
  const url = validateMcpUrl(serverUrl);
  const headers: Record<string, string> = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
  if (token) headers.Authorization = `Bearer ${token}`;
  const post = async (id: number, m: string, p: Record<string, unknown>) => {
    const res = await fetch(url, { method: "POST", headers, redirect: "error", signal: AbortSignal.timeout(20000), body: JSON.stringify({ jsonrpc: "2.0", id, method: m, params: p }) });
    const text = (await res.text()).slice(0, 200_000);
    if (!res.ok) throw new Error(`MCP server returned ${res.status}.`);
    const line = text.startsWith("event:") || text.includes("\ndata:") ? text.split("\n").find(l => l.startsWith("data:"))?.slice(5).trim() ?? text : text;
    const data = JSON.parse(line);
    if (data.error) throw new Error(data.error.message ?? "MCP server error.");
    return data.result;
  };
  await post(1, "initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "SAMURA", version: "1.0" } });
  return post(2, method, params);
}
