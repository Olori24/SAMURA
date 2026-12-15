import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { checkDistributedRateLimit } from "@/lib/distributed-rate-limit";
import { deleteOAuthAccount, loadOAuthAccount, oauthConfigured, slackAccessToken } from "@/lib/connectors/oauth-providers";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie" };

// Status, plus message search with the connecting user's own Slack token
// (search:read). Results only cover what that user can already see.
export async function GET(request: Request) {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, headers: noStore });
  const session = await getSession().catch(() => null);
  if (!session?.user) return NextResponse.json({ error: "Authentication required." }, { status: 401, headers: noStore });
  if (!oauthConfigured("slack")) {
    return NextResponse.json({ connected: false, setupRequired: true, matches: [] }, { headers: noStore });
  }
  const account = await loadOAuthAccount(session.user.id, "slack").catch(() => null);
  if (!account) return NextResponse.json({ connected: false, matches: [] }, { headers: noStore });

  const query = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 500);
  if (!query) return NextResponse.json({ connected: true, matches: [] }, { headers: noStore });

  const rate = await checkDistributedRateLimit("slack-search:" + session.user.id, 20, 60_000);
  if (rate.unavailable) return NextResponse.json({ error: "Slack search is temporarily unavailable." }, { status: 503, headers: noStore });
  if (!rate.allowed) return NextResponse.json({ error: "Slack search limit reached. Try again shortly." }, { status: 429, headers: noStore });

  const token = await slackAccessToken(session.user.id).catch(() => null);
  if (!token) {
    return NextResponse.json(
      { connected: true, needsReauthorization: true, matches: [], error: "Slack authorization expired or was revoked. Reconnect Slack." },
      { status: 401, headers: noStore },
    );
  }
  const response = await fetch(
    "https://slack.com/api/search.messages?" + new URLSearchParams({ query, count: "20", sort: "timestamp" }).toString(),
    { headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: AbortSignal.timeout(12_000) },
  ).catch(() => null);
  if (!response) return NextResponse.json({ error: "Slack could not be reached." }, { status: 502, headers: noStore });
  const data = await response.json().catch(() => null) as {
    ok?: boolean; error?: string;
    messages?: { matches?: Array<{ text?: string; username?: string; permalink?: string; ts?: string; channel?: { name?: string } }> };
  } | null;
  if (!data?.ok) {
    const needsReauthorization = data?.error === "invalid_auth" || data?.error === "token_revoked";
    return NextResponse.json(
      { connected: true, needsReauthorization, matches: [], error: needsReauthorization ? "Slack authorization expired or was revoked. Reconnect Slack." : "Slack search failed." },
      { status: needsReauthorization ? 401 : 502, headers: noStore },
    );
  }
  const matches = (data.messages?.matches ?? []).map(m => ({
    text: (m.text ?? "").slice(0, 1000), username: m.username ?? null,
    channel: m.channel?.name ?? null, permalink: m.permalink ?? null, ts: m.ts ?? null,
  }));
  return NextResponse.json({ connected: true, matches }, { headers: noStore });
}

export async function DELETE() {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, headers: noStore });
  const session = await getSession().catch(() => null);
  if (!session?.user) return NextResponse.json({ error: "Authentication required." }, { status: 401, headers: noStore });
  const account = await loadOAuthAccount(session.user.id, "slack").catch(() => null);
  if (account) {
    await fetch("https://slack.com/api/auth.revoke", {
      method: "POST", headers: { Authorization: "Bearer " + account.accessToken },
      cache: "no-store", signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
  }
  await deleteOAuthAccount(session.user.id, "slack");
  return NextResponse.json({ connected: false }, { headers: noStore });
}
