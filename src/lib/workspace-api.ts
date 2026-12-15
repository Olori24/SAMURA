import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { checkDistributedRateLimit } from "@/lib/distributed-rate-limit";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { parseBoundedJson } from "@/lib/parse-bounded-json";

export async function requireUser(service: string) {
  if (!isRuntimeConfigured()) return { error: NextResponse.json({ error: `${service} service is not configured.` }, { status: 503 }) };
  const session = await auth.api.getSession({ headers: await headers() }).catch(() => null);
  if (!session?.user) return { error: NextResponse.json({ error: "Authentication required." }, { status: 401 }) };
  return { user: session.user };
}
export async function rate(userId: string, key: string, limit = 60) {
  const result = await checkDistributedRateLimit(`${key}:${userId}`, limit, 60_000);
  if (result.unavailable) return NextResponse.json({ error: "Service is temporarily unavailable." }, { status: 503 });
  if (!result.allowed) return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429, headers: { "Retry-After": String(result.retryAfterSeconds) } });
  return null;
}
export async function body(request: Request, max = 16384) {
  const parsed = await parseBoundedJson(request, max);
  if (!parsed.ok) return { error: NextResponse.json({ error: parsed.tooLarge ? "Request is too large." : "Invalid JSON request body." }, { status: parsed.tooLarge ? 413 : 400 }) };
  return { value: parsed.value };
}
export const noStore = { headers: { "Cache-Control": "no-store" } };
export function unavailable(message: string) { return NextResponse.json({ error: message }, { status: 503, ...noStore }); }
