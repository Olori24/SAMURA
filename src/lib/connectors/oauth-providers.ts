import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { accounts } from "@/db/schema";
import { decryptConnectorToken, encryptConnectorToken } from "@/lib/connectors/github-token";
import { isValidVercelIntegrationSlug, parseVercelIntegrationMetadata, vercelIntegrationInstallUrl } from "@/lib/connectors/vercel";

/**
 * Google Drive (drive.file), Slack (search:read user token) and Vercel OAuth.
 * Vercel has two modes: the Integrations Console connectable-account
 * integration (Project/Deployment/Team/User Read, long-lived installation
 * token, preferred) and Sign in with Vercel (OIDC identity only, fallback
 * when only VERCEL_CLIENT_ID/SECRET are set).
 * Code is complete and env-gated: each connector reports available only when
 * its OAuth client credentials and the connector encryption key are set in
 * the deployment environment. Tokens are AES-256-GCM encrypted at rest in
 * the accounts table, same as GitHub/Vercel. No credential is ever logged
 * or returned to the browser.
 */
export type OAuthProviderId = "google-drive" | "slack" | "vercel";

export const OAUTH_PROVIDERS = {
  "google-drive": {
    providerId: "samura-google-drive",
    clientIdEnv: "GOOGLE_CLIENT_ID",
    clientSecretEnv: "GOOGLE_CLIENT_SECRET",
    callbackPath: "/api/connectors/google-drive/callback",
    stateCookie: "samura_drive_oauth_state",
    cookiePath: "/api/connectors/google-drive",
    resultParam: "drive",
  },
  vercel: {
    providerId: "samura-vercel",
    clientIdEnv: "VERCEL_CLIENT_ID",
    clientSecretEnv: "VERCEL_CLIENT_SECRET",
    callbackPath: "/api/connectors/vercel/callback",
    stateCookie: "samura_vercel_oauth_state",
    cookiePath: "/api/connectors/vercel",
    resultParam: "vercel",
  },
  slack: {
    providerId: "samura-slack",
    clientIdEnv: "SLACK_CLIENT_ID",
    clientSecretEnv: "SLACK_CLIENT_SECRET",
    callbackPath: "/api/connectors/slack/callback",
    stateCookie: "samura_slack_oauth_state",
    cookiePath: "/api/connectors/slack",
    resultParam: "slack",
  },
} as const;

function encryptionReady() {
  const key = process.env.SAMURA_CONNECTOR_ENCRYPTION_KEY;
  return Boolean(key && key.length >= 32);
}

/** Integrations Console integration: client credentials plus URL slug. */
export function vercelIntegrationConfigured() {
  return encryptionReady()
    && Boolean(process.env.VERCEL_INTEGRATION_CLIENT_ID && process.env.VERCEL_INTEGRATION_CLIENT_SECRET)
    && isValidVercelIntegrationSlug(process.env.VERCEL_INTEGRATION_SLUG);
}

/** Sign in with Vercel app (identity only; API permissions are private beta). */
export function vercelSignInConfigured() {
  return encryptionReady()
    && Boolean(process.env.VERCEL_CLIENT_ID && process.env.VERCEL_CLIENT_SECRET);
}

export function oauthConfigured(id: OAuthProviderId) {
  if (id === "vercel") return vercelIntegrationConfigured() || vercelSignInConfigured();
  const cfg = OAUTH_PROVIDERS[id];
  return Boolean(process.env[cfg.clientIdEnv] && process.env[cfg.clientSecretEnv] && encryptionReady());
}

export function callbackUrl(id: OAuthProviderId) {
  const cfg = OAUTH_PROVIDERS[id];
  return process.env.BETTER_AUTH_URL
    ? new URL(cfg.callbackPath, process.env.BETTER_AUTH_URL).toString()
    : "https://samura-ai.vercel.app" + cfg.callbackPath;
}

export function authorizeUrl(id: OAuthProviderId, state: string, pkce?: { codeChallenge: string; nonce: string }) {
  const cfg = OAUTH_PROVIDERS[id];
  const clientId = process.env[cfg.clientIdEnv] ?? "";
  if (id === "google-drive") {
    // drive.file is non-sensitive: only files SAMURA creates or the user
    // opens with SAMURA. Whole-Drive search would need restricted scopes
    // plus Google verification and annual CASA, so it is not requested.
    return "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
      client_id: clientId, redirect_uri: callbackUrl(id), response_type: "code",
      scope: "https://www.googleapis.com/auth/drive.file openid email",
      access_type: "offline", prompt: "consent", state,
    }).toString();
  }
  if (id === "vercel") {
    if (vercelIntegrationConfigured()) {
      // Connectable-account integration install. The user picks a personal
      // account or team and all or selected projects on Vercel; scopes are
      // the Console API scopes, so no scope/PKCE parameters are sent.
      return vercelIntegrationInstallUrl(process.env.VERCEL_INTEGRATION_SLUG ?? "", state);
    }
    // Fallback: Sign in with Vercel (OAuth 2.0 + OIDC + PKCE S256). Users
    // log in on Vercel and approve; they never paste a token into SAMURA.
    // Access tokens last 1 hour, refresh tokens 30 days and rotate on use.
    // API resource permissions (Projects etc.) are configured on the
    // Vercel App and are in private beta per Vercel docs, so project
    // listing works only where the granted permissions allow it.
    return "https://vercel.com/oauth/authorize?" + new URLSearchParams({
      client_id: clientId, redirect_uri: callbackUrl(id), response_type: "code",
      scope: "openid email profile offline_access", state,
      nonce: pkce?.nonce ?? "", code_challenge: pkce?.codeChallenge ?? "",
      code_challenge_method: "S256",
    }).toString();
  }
  // search:read is a user-token scope; bot tokens cannot search messages.
  return "https://slack.com/oauth/v2/authorize?" + new URLSearchParams({
    client_id: clientId, redirect_uri: callbackUrl(id),
    user_scope: "search:read", state,
  }).toString();
}

export async function storeOAuthToken(userId: string, id: OAuthProviderId, data: {
  accountId: string; accessToken: string; refreshToken?: string | null;
  scope?: string | null; expiresInSeconds?: number | null;
}) {
  const cfg = OAUTH_PROVIDERS[id];
  const db = getDb();
  const now = new Date();
  const values = {
    accountId: data.accountId,
    accessToken: encryptConnectorToken(data.accessToken),
    refreshToken: data.refreshToken ? encryptConnectorToken(data.refreshToken) : null,
    scope: data.scope ?? null,
    accessTokenExpiresAt: data.expiresInSeconds ? new Date(now.getTime() + data.expiresInSeconds * 1000) : null,
    updatedAt: now,
  };
  const [existing] = await db.select({ id: accounts.id }).from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, cfg.providerId))).limit(1);
  if (existing) {
    await db.update(accounts).set(values).where(eq(accounts.id, existing.id));
  } else {
    await db.insert(accounts).values({
      id: randomUUID(), userId, providerId: cfg.providerId, createdAt: now, ...values,
    });
  }
}

export async function loadOAuthAccount(userId: string, id: OAuthProviderId) {
  const cfg = OAUTH_PROVIDERS[id];
  const [account] = await getDb().select().from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, cfg.providerId))).limit(1);
  if (!account?.accessToken) return null;
  return {
    accountId: account.accountId,
    accessToken: decryptConnectorToken(account.accessToken),
    refreshToken: account.refreshToken ? decryptConnectorToken(account.refreshToken) : null,
    expiresAt: account.accessTokenExpiresAt,
    scope: account.scope,
  };
}

export async function deleteOAuthAccount(userId: string, id: OAuthProviderId) {
  const cfg = OAUTH_PROVIDERS[id];
  await getDb().delete(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, cfg.providerId)));
}

/** Drive access token, refreshed once when expired and a refresh token exists. */
export async function driveAccessToken(userId: string): Promise<string | null> {
  const account = await loadOAuthAccount(userId, "google-drive");
  if (!account) return null;
  const expired = account.expiresAt && account.expiresAt.getTime() < Date.now() + 60_000;
  if (!expired) return account.accessToken;
  if (!account.refreshToken) return null;
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      refresh_token: account.refreshToken, grant_type: "refresh_token",
    }),
    cache: "no-store", signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) return null;
  const data = await response.json() as { access_token?: string; expires_in?: number };
  if (!data.access_token) return null;
  await storeOAuthToken(userId, "google-drive", {
    accountId: account.accountId, accessToken: data.access_token,
    refreshToken: account.refreshToken, expiresInSeconds: data.expires_in ?? null,
  });
  return data.access_token;
}

/** Vercel access token, refreshed (rotating) once when expired. */
export async function vercelAccessToken(userId: string): Promise<string | null> {
  const account = await loadOAuthAccount(userId, "vercel");
  if (!account) return null;
  // Integration installation tokens are long-lived with no refresh token;
  // they stay valid until the user uninstalls the integration on Vercel.
  if (parseVercelIntegrationMetadata(account.scope)) return account.accessToken;
  const expired = account.expiresAt && account.expiresAt.getTime() < Date.now() + 60_000;
  if (!expired) return account.accessToken;
  if (!account.refreshToken) return null;
  const response = await fetch("https://api.vercel.com/login/oauth/token", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: process.env.VERCEL_CLIENT_ID ?? "",
      client_secret: process.env.VERCEL_CLIENT_SECRET ?? "",
      refresh_token: account.refreshToken,
    }),
    cache: "no-store", signal: AbortSignal.timeout(12_000),
  }).catch(() => null);
  if (!response?.ok) return null;
  const data = await response.json() as { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string };
  if (!data.access_token) return null;
  await storeOAuthToken(userId, "vercel", {
    accountId: account.accountId, accessToken: data.access_token,
    refreshToken: data.refresh_token ?? account.refreshToken,
    scope: data.scope ?? null, expiresInSeconds: data.expires_in ?? null,
  });
  return data.access_token;
}

/** Best-effort revocation at Vercel, then delete the stored credential. */
export async function disconnectVercel(userId: string): Promise<{ kind: "integration" | "sign_in" | "none"; revoked: boolean }> {
  const account = await loadOAuthAccount(userId, "vercel").catch(() => null);
  if (account && parseVercelIntegrationMetadata(account.scope)) {
    // Read-only integration: no revocation endpoint is in scope. Deleting
    // SAMURA's copy stops SAMURA using it; the user removes the
    // installation in Vercel (Settings, Integrations) to invalidate it.
    await deleteOAuthAccount(userId, "vercel");
    return { kind: "integration", revoked: false };
  }
  if (account) {
    await fetch("https://api.vercel.com/login/oauth/token/revoke", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        token: account.refreshToken ?? account.accessToken,
        client_id: process.env.VERCEL_CLIENT_ID ?? "",
        client_secret: process.env.VERCEL_CLIENT_SECRET ?? "",
      }),
      cache: "no-store", signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
  }
  await deleteOAuthAccount(userId, "vercel");
  return { kind: account ? "sign_in" : "none", revoked: Boolean(account) };
}

/**
 * Slack user token, refreshed once when expired. Only needed when the Slack
 * app has token rotation enabled (12 hour tokens plus rotating refresh
 * tokens); without rotation Slack issues no expiry and this is a pass-through.
 */
export async function slackAccessToken(userId: string): Promise<string | null> {
  const account = await loadOAuthAccount(userId, "slack");
  if (!account) return null;
  const expired = account.expiresAt && account.expiresAt.getTime() < Date.now() + 60_000;
  if (!expired) return account.accessToken;
  if (!account.refreshToken) return null;
  const response = await fetch("https://slack.com/api/oauth.v2.access", {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      client_id: process.env.SLACK_CLIENT_ID ?? "",
      client_secret: process.env.SLACK_CLIENT_SECRET ?? "",
      refresh_token: account.refreshToken,
    }),
    cache: "no-store", signal: AbortSignal.timeout(12_000),
  }).catch(() => null);
  if (!response?.ok) return null;
  const data = await response.json().catch(() => null) as {
    ok?: boolean; access_token?: string; refresh_token?: string; expires_in?: number; scope?: string;
  } | null;
  if (!data?.ok || !data.access_token) return null;
  await storeOAuthToken(userId, "slack", {
    accountId: account.accountId, accessToken: data.access_token,
    refreshToken: data.refresh_token ?? account.refreshToken,
    scope: data.scope ?? account.scope, expiresInSeconds: data.expires_in ?? null,
  });
  return data.access_token;
}
