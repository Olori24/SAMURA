import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { accounts } from "@/db/schema";
import { getSession } from "@/lib/session";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { decryptConnectorToken, encryptConnectorToken } from "@/lib/connectors/github-token";
import { VERCEL_PROVIDER_ID, isPlausibleVercelToken, mapVercelProjects } from "@/lib/connectors/vercel";

export const runtime = "nodejs";
const noStore = { headers: { "Cache-Control": "no-store" } };

async function requireUser() {
  const session = await getSession().catch(() => null);
  return session?.user ?? null;
}
async function vercelFetch(token: string, path: string) {
  return fetch("https://api.vercel.com" + path, {
    headers: { Authorization: "Bearer " + token },
    cache: "no-store", signal: AbortSignal.timeout(10_000),
  });
}

export async function GET() {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, ...noStore });
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401, ...noStore });
  const [account] = await getDb().select({ accessToken: accounts.accessToken }).from(accounts)
    .where(and(eq(accounts.userId, user.id), eq(accounts.providerId, VERCEL_PROVIDER_ID))).limit(1);
  if (!account?.accessToken) return NextResponse.json({ connected: false }, noStore);
  try {
    const token = decryptConnectorToken(account.accessToken);
    const [userRes, projectsRes] = await Promise.all([
      vercelFetch(token, "/v2/user"),
      vercelFetch(token, "/v9/projects?limit=50"),
    ]);
    if (userRes.status === 401 || userRes.status === 403) return NextResponse.json({ connected: true, needsReauthorization: true }, noStore);
    if (!userRes.ok) return NextResponse.json({ error: "Vercel could not verify the connection." }, { status: 502, ...noStore });
    const profile = await userRes.json() as { user?: { username?: string; email?: string; name?: string } };
    const projects = projectsRes.ok ? mapVercelProjects(await projectsRes.json()) : [];
    return NextResponse.json({
      connected: true,
      account: { username: profile.user?.username ?? null, name: profile.user?.name ?? null },
      projects,
    }, noStore);
  } catch {
    return NextResponse.json({ error: "The Vercel connection could not be read securely." }, { status: 503, ...noStore });
  }
}

export async function POST(request: Request) {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, ...noStore });
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401, ...noStore });
  if (!process.env.SAMURA_CONNECTOR_ENCRYPTION_KEY || process.env.SAMURA_CONNECTOR_ENCRYPTION_KEY.length < 32) {
    return NextResponse.json({ error: "Connector encryption is not configured yet." }, { status: 503, ...noStore });
  }
  let body: { token?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400, ...noStore }); }
  if (!isPlausibleVercelToken(body.token)) return NextResponse.json({ error: "Enter a valid Vercel API token." }, { status: 400, ...noStore });
  const token = body.token.trim();
  try {
    const verify = await vercelFetch(token, "/v2/user");
    if (!verify.ok) return NextResponse.json({ error: "Vercel rejected that token. Check it and try again." }, { status: 400, ...noStore });
    const profile = await verify.json() as { user?: { id?: string; username?: string } };
    const db = getDb(), now = new Date(), encrypted = encryptConnectorToken(token);
    const [existing] = await db.select({ id: accounts.id }).from(accounts)
      .where(and(eq(accounts.userId, user.id), eq(accounts.providerId, VERCEL_PROVIDER_ID))).limit(1);
    if (existing) {
      await db.update(accounts).set({ accountId: profile.user?.id ?? "vercel", accessToken: encrypted, refreshToken: null, scope: "api-token", updatedAt: now })
        .where(and(eq(accounts.id, existing.id), eq(accounts.userId, user.id)));
    } else {
      await db.insert(accounts).values({
        id: randomUUID(), accountId: profile.user?.id ?? "vercel", providerId: VERCEL_PROVIDER_ID,
        userId: user.id, accessToken: encrypted, scope: "api-token", createdAt: now, updatedAt: now,
      });
    }
    return NextResponse.json({ connected: true, account: { username: profile.user?.username ?? null } }, noStore);
  } catch {
    return NextResponse.json({ error: "Could not connect Vercel securely." }, { status: 503, ...noStore });
  }
}

export async function DELETE() {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, ...noStore });
  const user = await requireUser();
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401, ...noStore });
  await getDb().delete(accounts).where(and(eq(accounts.userId, user.id), eq(accounts.providerId, VERCEL_PROVIDER_ID)));
  return NextResponse.json({ connected: false, credentialDeleted: true }, noStore);
}
