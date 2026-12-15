import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { checkDistributedRateLimit } from "@/lib/distributed-rate-limit";
import { deleteOAuthAccount, driveAccessToken, loadOAuthAccount, oauthConfigured } from "@/lib/connectors/oauth-providers";

export const runtime = "nodejs";
const noStore = { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie" };

// Status + files SAMURA can access under drive.file (created by SAMURA or
// opened with SAMURA). Whole-Drive search needs restricted scopes and is
// deliberately not requested.
export async function GET() {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, headers: noStore });
  const session = await getSession().catch(() => null);
  if (!session?.user) return NextResponse.json({ error: "Authentication required." }, { status: 401, headers: noStore });
  if (!oauthConfigured("google-drive")) {
    return NextResponse.json({ connected: false, setupRequired: true, files: [] }, { headers: noStore });
  }
  const account = await loadOAuthAccount(session.user.id, "google-drive").catch(() => null);
  if (!account) return NextResponse.json({ connected: false, files: [] }, { headers: noStore });
  const rate = await checkDistributedRateLimit("drive-list:" + session.user.id, 30, 60_000);
  if (rate.unavailable) return NextResponse.json({ error: "Drive is temporarily unavailable." }, { status: 503, headers: noStore });
  if (!rate.allowed) return NextResponse.json({ error: "Drive limit reached. Try again shortly." }, { status: 429, headers: noStore });

  const token = await driveAccessToken(session.user.id).catch(() => null);
  if (!token) {
    return NextResponse.json({ connected: true, needsReauthorization: true, files: [] }, { headers: noStore });
  }
  const response = await fetch(
    "https://www.googleapis.com/drive/v3/files?pageSize=50&orderBy=modifiedTime desc&fields=files(id,name,mimeType,modifiedTime,webViewLink,size)",
    { headers: { Authorization: "Bearer " + token }, cache: "no-store", signal: AbortSignal.timeout(12_000) },
  ).catch(() => null);
  if (!response) return NextResponse.json({ error: "Google Drive could not be reached." }, { status: 502, headers: noStore });
  if (response.status === 401) {
    return NextResponse.json({ connected: true, needsReauthorization: true, files: [] }, { headers: noStore });
  }
  if (!response.ok) return NextResponse.json({ error: "Google Drive could not list files." }, { status: 502, headers: noStore });
  const data = await response.json() as { files?: Array<Record<string, unknown>> };
  return NextResponse.json({ connected: true, files: data.files ?? [] }, { headers: noStore });
}

export async function DELETE() {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, headers: noStore });
  const session = await getSession().catch(() => null);
  if (!session?.user) return NextResponse.json({ error: "Authentication required." }, { status: 401, headers: noStore });
  const account = await loadOAuthAccount(session.user.id, "google-drive").catch(() => null);
  if (account) {
    // Best-effort revocation at Google, then delete the stored credential.
    await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: account.refreshToken ?? account.accessToken }),
      cache: "no-store", signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
  }
  await deleteOAuthAccount(session.user.id, "google-drive");
  return NextResponse.json({ connected: false }, { headers: noStore });
}
