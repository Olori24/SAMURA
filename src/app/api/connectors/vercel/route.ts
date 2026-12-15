import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { checkDistributedRateLimit } from "@/lib/distributed-rate-limit";
import { disconnectVercel, loadOAuthAccount, oauthConfigured, vercelAccessToken } from "@/lib/connectors/oauth-providers";
import { mapVercelDeployments, mapVercelProjects, mapVercelTeam, parseVercelIntegrationMetadata } from "@/lib/connectors/vercel";

export const runtime = "nodejs";
const noStore = { headers: { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie" } };

// Vercel connects by OAuth only, never token paste. Preferred mode is the
// Integrations Console connectable-account integration (Project, Deployment,
// Team and User Read; the user chooses account/team and projects on Vercel).
// Sign in with Vercel remains an identity-only fallback. Tokens are
// AES-256-GCM encrypted at rest and never returned to the browser.
export async function GET() {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, ...noStore });
  const session = await getSession().catch(() => null);
  if (!session?.user) return NextResponse.json({ error: "Authentication required." }, { status: 401, ...noStore });
  if (!oauthConfigured("vercel")) {
    return NextResponse.json({ connected: false, setupRequired: true, projects: [], deployments: [] }, noStore);
  }
  const account = await loadOAuthAccount(session.user.id, "vercel").catch(() => null);
  if (!account) return NextResponse.json({ connected: false, projects: [], deployments: [] }, noStore);
  const rate = await checkDistributedRateLimit("vercel-read:" + session.user.id, 30, 60_000);
  if (rate.unavailable) return NextResponse.json({ error: "Vercel is temporarily unavailable." }, { status: 503, ...noStore });
  if (!rate.allowed) return NextResponse.json({ error: "Vercel limit reached. Try again shortly." }, { status: 429, ...noStore });
  const token = await vercelAccessToken(session.user.id).catch(() => null);
  if (!token) return NextResponse.json({ connected: true, needsReauthorization: true, projects: [], deployments: [] }, noStore);

  const integration = parseVercelIntegrationMetadata(account.scope);
  const teamQuery = integration?.teamId ? "&teamId=" + encodeURIComponent(integration.teamId) : "";
  const headers = { Authorization: "Bearer " + token };
  const get = (path: string) => fetch("https://api.vercel.com" + path, {
    headers, cache: "no-store", signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  try {
    if (integration) {
      const [userRes, teamRes, projectsRes, deploymentsRes] = await Promise.all([
        get("/v2/user" + (teamQuery ? "?" + teamQuery.slice(1) : "")),
        integration.teamId ? get("/v2/teams/" + encodeURIComponent(integration.teamId)) : Promise.resolve(null),
        get("/v9/projects?limit=50" + teamQuery),
        get("/v6/deployments?limit=20" + teamQuery),
      ]);
      if (!userRes || !projectsRes || !deploymentsRes) {
        return NextResponse.json({ error: "Vercel could not be reached." }, { status: 502, ...noStore });
      }
      if (userRes.status === 401 || userRes.status === 403) {
        // Installation removed on Vercel or token invalidated.
        return NextResponse.json({ connected: true, authType: "integration", needsReauthorization: true, projects: [], deployments: [] }, noStore);
      }
      const user = userRes.ok
        ? (await userRes.json() as { user?: { username?: string; name?: string } }).user : undefined;
      const team = teamRes?.ok ? mapVercelTeam(await teamRes.json()) : null;
      return NextResponse.json({
        connected: true,
        authType: "integration",
        account: { username: user?.username ?? null, name: user?.name ?? null },
        team: team ?? (integration.teamId ? { id: integration.teamId, slug: null, name: null } : null),
        projects: projectsRes.ok ? mapVercelProjects(await projectsRes.json()) : [],
        deployments: deploymentsRes.ok ? mapVercelDeployments(await deploymentsRes.json()) : [],
        projectsPermission: projectsRes.ok,
        deploymentsPermission: deploymentsRes.ok,
      }, noStore);
    }
    const [infoRes, projectsRes] = await Promise.all([
      get("/login/oauth/userinfo"),
      get("/v9/projects?limit=50"),
    ]);
    if (!infoRes || !projectsRes) {
      return NextResponse.json({ error: "Vercel could not be reached." }, { status: 502, ...noStore });
    }
    if (infoRes.status === 401 || infoRes.status === 403) {
      return NextResponse.json({ connected: true, authType: "sign_in", needsReauthorization: true, projects: [], deployments: [] }, noStore);
    }
    const info = infoRes.ok ? await infoRes.json() as { preferred_username?: string; name?: string } : null;
    // Project listing needs the Projects permission on the Sign in with
    // Vercel App (private beta). Identity still proves the login connection.
    return NextResponse.json({
      connected: true,
      authType: "sign_in",
      account: { username: info?.preferred_username ?? null, name: info?.name ?? null },
      team: null,
      projects: projectsRes.ok ? mapVercelProjects(await projectsRes.json()) : [],
      deployments: [],
      projectsPermission: projectsRes.ok,
      deploymentsPermission: false,
    }, noStore);
  } catch {
    return NextResponse.json({ error: "Vercel could not be reached." }, { status: 502, ...noStore });
  }
}

// Token paste was removed by owner directive: OAuth only.
export async function POST() {
  return NextResponse.json(
    { error: "Vercel connects by approving SAMURA on Vercel. Token paste is not supported." },
    { status: 410, ...noStore },
  );
}

export async function DELETE() {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, ...noStore });
  const session = await getSession().catch(() => null);
  if (!session?.user) return NextResponse.json({ error: "Authentication required." }, { status: 401, ...noStore });
  const result = await disconnectVercel(session.user.id);
  return NextResponse.json({ connected: false, ...result }, noStore);
}
