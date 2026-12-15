import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { disconnectVercel, loadOAuthAccount, oauthConfigured, vercelAccessToken } from "@/lib/connectors/oauth-providers";
import { mapVercelProjects } from "@/lib/connectors/vercel";

export const runtime = "nodejs";
const noStore = { headers: { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie" } };

// Vercel connects by OAuth login only (Sign in with Vercel). Users never
// paste a token into SAMURA. Tokens are encrypted at rest, refreshed with
// rotation, and revoked at Vercel on disconnect.
export async function GET() {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, ...noStore });
  const session = await getSession().catch(() => null);
  if (!session?.user) return NextResponse.json({ error: "Authentication required." }, { status: 401, ...noStore });
  if (!oauthConfigured("vercel")) {
    return NextResponse.json({ connected: false, setupRequired: true, projects: [] }, noStore);
  }
  const account = await loadOAuthAccount(session.user.id, "vercel").catch(() => null);
  if (!account) return NextResponse.json({ connected: false, projects: [] }, noStore);
  const token = await vercelAccessToken(session.user.id).catch(() => null);
  if (!token) return NextResponse.json({ connected: true, needsReauthorization: true, projects: [] }, noStore);
  try {
    const headers = { Authorization: "Bearer " + token };
    const [infoRes, projectsRes] = await Promise.all([
      fetch("https://api.vercel.com/login/oauth/userinfo", { headers, cache: "no-store", signal: AbortSignal.timeout(10_000) }),
      fetch("https://api.vercel.com/v9/projects?limit=50", { headers, cache: "no-store", signal: AbortSignal.timeout(10_000) }),
    ]);
    if (infoRes.status === 401 || infoRes.status === 403) {
      return NextResponse.json({ connected: true, needsReauthorization: true, projects: [] }, noStore);
    }
    const info = infoRes.ok ? await infoRes.json() as { preferred_username?: string; name?: string } : null;
    // Project listing needs the Projects permission on the Vercel App
    // (private beta). Identity still proves the login connection.
    const projects = projectsRes.ok ? mapVercelProjects(await projectsRes.json()) : [];
    return NextResponse.json({
      connected: true,
      account: { username: info?.preferred_username ?? null, name: info?.name ?? null },
      projects,
      projectsPermission: projectsRes.ok,
    }, noStore);
  } catch {
    return NextResponse.json({ error: "Vercel could not be reached." }, { status: 502, ...noStore });
  }
}

// Token paste was removed by owner directive: OAuth login only.
export async function POST() {
  return NextResponse.json(
    { error: "Vercel connects by logging in with Vercel. Token paste is not supported." },
    { status: 410, ...noStore },
  );
}

export async function DELETE() {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, ...noStore });
  const session = await getSession().catch(() => null);
  if (!session?.user) return NextResponse.json({ error: "Authentication required." }, { status: 401, ...noStore });
  await disconnectVercel(session.user.id);
  return NextResponse.json({ connected: false, revoked: true }, noStore);
}
