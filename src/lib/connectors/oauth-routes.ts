import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { checkDistributedRateLimit } from "@/lib/distributed-rate-limit";
import {
  OAUTH_PROVIDERS, authorizeUrl, callbackUrl, oauthConfigured, storeOAuthToken,
  vercelIntegrationConfigured, type OAuthProviderId,
} from "@/lib/connectors/oauth-providers";
import { encodeVercelIntegrationMetadata, safeVercelNextUrl } from "@/lib/connectors/vercel";

export async function oauthAuthorize(id: OAuthProviderId, request: Request) {
  const cfg = OAUTH_PROVIDERS[id];
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503 });
  const session = await getSession().catch(() => null);
  if (!session?.user) return NextResponse.redirect(new URL("/login", request.url));
  const rate = await checkDistributedRateLimit(`${id}-oauth-start:` + session.user.id, 5, 60_000);
  if (rate.unavailable) return NextResponse.json({ error: "Rate limiting is temporarily unavailable." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  if (!rate.allowed) return NextResponse.json({ error: "Too many connection attempts. Wait a minute and try again." }, { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds), "Cache-Control": "no-store" } });
  if (!oauthConfigured(id)) {
    return NextResponse.redirect(new URL(`/studio/connect?${cfg.resultParam}=setup_required`, request.url));
  }
  const state = randomBytes(32).toString("hex");
  // Vercel requires PKCE (S256) and supports nonce replay protection.
  const codeVerifier = randomBytes(48).toString("base64url");
  const nonce = randomBytes(24).toString("hex");
  // PKCE/nonce apply to Sign in with Vercel only; the integration install
  // flow is a plain state-bound redirect to vercel.com/integrations/<slug>/new.
  const vercelSignIn = id === "vercel" && !vercelIntegrationConfigured();
  const pkce = vercelSignIn
    ? { codeChallenge: createHash("sha256").update(codeVerifier).digest("base64url"), nonce }
    : undefined;
  const response = NextResponse.redirect(authorizeUrl(id, state, pkce));
  if (vercelSignIn) {
    const opts = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: cfg.cookiePath, maxAge: 600 };
    response.cookies.set("samura_vercel_oauth_verifier", codeVerifier, opts);
    response.cookies.set("samura_vercel_oauth_nonce", nonce, opts);
  }
  response.cookies.set(cfg.stateCookie, state, {
    httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
    path: cfg.cookiePath, maxAge: 600,
  });
  return response;
}

export async function oauthCallback(id: OAuthProviderId, request: Request) {
  const cfg = OAUTH_PROVIDERS[id];
  const url = new URL(request.url);
  const clear = (response: NextResponse) => {
    response.cookies.set(cfg.stateCookie, "", {
      httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax",
      path: cfg.cookiePath, maxAge: 0,
    });
    if (id === "vercel") {
      for (const name of ["samura_vercel_oauth_verifier", "samura_vercel_oauth_nonce"]) {
        response.cookies.set(name, "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: cfg.cookiePath, maxAge: 0 });
      }
    }
    return response;
  };
  const fail = (reason: string) => clear(NextResponse.redirect(
    new URL(`/studio/connect?${cfg.resultParam}=` + encodeURIComponent(reason), url.origin),
  ));
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503 });

  const state = url.searchParams.get("state") ?? "";
  const cookieState = request.headers.get("cookie")?.split(";").map(v => v.trim())
    .find(v => v.startsWith(cfg.stateCookie + "="))?.slice(cfg.stateCookie.length + 1) ?? "";
  const validState = state.length === 64 && cookieState.length === 64
    && timingSafeEqual(Buffer.from(state), Buffer.from(cookieState));
  if (!validState) return fail("invalid_state");
  if (url.searchParams.has("error")) return fail("cancelled");

  const session = await getSession().catch(() => null);
  if (!session?.user) return clear(NextResponse.redirect(new URL("/login", url.origin)));
  const code = url.searchParams.get("code");
  if (!code || !oauthConfigured(id)) return fail("setup_required");

  try {
    if (id === "google-drive") {
      const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code, client_id: process.env.GOOGLE_CLIENT_ID ?? "",
          client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
          redirect_uri: callbackUrl(id), grant_type: "authorization_code",
        }),
        cache: "no-store", signal: AbortSignal.timeout(12_000),
      });
      if (!tokenResponse.ok) return fail("token_exchange_failed");
      const token = await tokenResponse.json() as {
        access_token?: string; refresh_token?: string; scope?: string; expires_in?: number;
      };
      if (!token.access_token) return fail("token_exchange_failed");
      const about = await fetch("https://www.googleapis.com/drive/v3/about?fields=user", {
        headers: { Authorization: "Bearer " + token.access_token },
        cache: "no-store", signal: AbortSignal.timeout(12_000),
      });
      const user = about.ok ? (await about.json() as { user?: { permissionId?: string; emailAddress?: string } }).user : undefined;
      await storeOAuthToken(session.user.id, id, {
        accountId: user?.permissionId ?? user?.emailAddress ?? session.user.id,
        accessToken: token.access_token, refreshToken: token.refresh_token ?? null,
        scope: token.scope ?? null, expiresInSeconds: token.expires_in ?? null,
      });
    } else if (id === "vercel" && url.searchParams.has("configurationId")) {
      // Integrations Console install callback: code + configurationId +
      // teamId (team installs) + next. Exchange at /v2/oauth/access_token;
      // the returned installation token is long-lived (no refresh token).
      if (!vercelIntegrationConfigured()) return fail("setup_required");
      const configurationId = url.searchParams.get("configurationId") ?? "";
      const tokenResponse = await fetch("https://api.vercel.com/v2/oauth/access_token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: process.env.VERCEL_INTEGRATION_CLIENT_ID ?? "",
          client_secret: process.env.VERCEL_INTEGRATION_CLIENT_SECRET ?? "",
          code, redirect_uri: callbackUrl(id),
        }),
        cache: "no-store", signal: AbortSignal.timeout(12_000),
      });
      if (!tokenResponse.ok) return fail("token_exchange_failed");
      const token = await tokenResponse.json() as {
        access_token?: string; token_type?: string; installation_id?: string;
        user_id?: string; team_id?: string | null;
      };
      if (!token.access_token) return fail("token_exchange_failed");
      const installationId = token.installation_id ?? configurationId;
      await storeOAuthToken(session.user.id, id, {
        accountId: installationId,
        accessToken: token.access_token, refreshToken: null,
        scope: encodeVercelIntegrationMetadata({
          installationId,
          teamId: token.team_id ?? url.searchParams.get("teamId"),
          userId: token.user_id ?? null,
        }),
        expiresInSeconds: null,
      });
      // Completing the installation requires visiting Vercel's next URL;
      // skipping it cancels the install and invalidates the token.
      const next = safeVercelNextUrl(url.searchParams.get("next"));
      if (next) return clear(NextResponse.redirect(next));
    } else if (id === "vercel") {
      const cookieValue = (name: string) => request.headers.get("cookie")?.split(";").map(v => v.trim())
        .find(v => v.startsWith(name + "="))?.slice(name.length + 1) ?? "";
      const codeVerifier = cookieValue("samura_vercel_oauth_verifier");
      const nonce = cookieValue("samura_vercel_oauth_nonce");
      if (!codeVerifier || !nonce) return fail("invalid_state");
      const tokenResponse = await fetch("https://api.vercel.com/login/oauth/token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code", code,
          client_id: process.env.VERCEL_CLIENT_ID ?? "",
          client_secret: process.env.VERCEL_CLIENT_SECRET ?? "",
          code_verifier: codeVerifier, redirect_uri: callbackUrl(id),
        }),
        cache: "no-store", signal: AbortSignal.timeout(12_000),
      });
      if (!tokenResponse.ok) return fail("token_exchange_failed");
      const token = await tokenResponse.json() as {
        access_token?: string; refresh_token?: string; id_token?: string;
        scope?: string; expires_in?: number;
      };
      if (!token.access_token) return fail("token_exchange_failed");
      // Verify the OIDC nonce claim when an ID token is issued.
      if (token.id_token) {
        try {
          const payload = JSON.parse(Buffer.from(token.id_token.split(".")[1] ?? "", "base64url").toString("utf8")) as { nonce?: string };
          if (payload.nonce !== nonce) return fail("invalid_state");
        } catch { return fail("invalid_state"); }
      }
      const info = await fetch("https://api.vercel.com/login/oauth/userinfo", {
        headers: { Authorization: "Bearer " + token.access_token },
        cache: "no-store", signal: AbortSignal.timeout(12_000),
      }).catch(() => null);
      const user = info?.ok ? await info.json() as { sub?: string; preferred_username?: string; email?: string } : null;
      await storeOAuthToken(session.user.id, id, {
        accountId: user?.sub ?? user?.preferred_username ?? session.user.id,
        accessToken: token.access_token, refreshToken: token.refresh_token ?? null,
        scope: token.scope ?? null, expiresInSeconds: token.expires_in ?? null,
      });
    } else {
      const tokenResponse = await fetch("https://slack.com/api/oauth.v2.access", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code, client_id: process.env.SLACK_CLIENT_ID ?? "",
          client_secret: process.env.SLACK_CLIENT_SECRET ?? "",
          redirect_uri: callbackUrl(id),
        }),
        cache: "no-store", signal: AbortSignal.timeout(12_000),
      });
      if (!tokenResponse.ok) return fail("token_exchange_failed");
      const token = await tokenResponse.json() as {
        ok?: boolean; team?: { id?: string };
        authed_user?: { id?: string; access_token?: string; refresh_token?: string; expires_in?: number; scope?: string };
      };
      const userToken = token.authed_user?.access_token;
      if (!token.ok || !userToken) return fail("token_exchange_failed");
      await storeOAuthToken(session.user.id, id, {
        accountId: `${token.team?.id ?? "team"}:${token.authed_user?.id ?? "user"}`,
        accessToken: userToken, scope: token.authed_user?.scope ?? null,
        // Present only when Slack token rotation is enabled on the app.
        refreshToken: token.authed_user?.refresh_token ?? null,
        expiresInSeconds: token.authed_user?.expires_in ?? null,
      });
    }
  } catch {
    return fail("token_exchange_failed");
  }
  return clear(NextResponse.redirect(new URL(`/studio/connect?${cfg.resultParam}=connected`, url.origin)));
}
