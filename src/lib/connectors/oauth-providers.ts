import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { accounts } from "@/db/schema";
import { decryptConnectorToken, encryptConnectorToken } from "@/lib/connectors/github-token";

/**
 * Google Drive (drive.file) and Slack (search:read user token) OAuth.
 * Code is complete and env-gated: each connector reports available only when
 * its OAuth client credentials and the connector encryption key are set in
 * the deployment environment. Tokens are AES-256-GCM encrypted at rest in
 * the accounts table, same as GitHub/Vercel. No credential is ever logged
 * or returned to the browser.
 */
export type OAuthProviderId = "google-drive" | "slack";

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

export function oauthConfigured(id: OAuthProviderId) {
  const cfg = OAUTH_PROVIDERS[id];
  const key = process.env.SAMURA_CONNECTOR_ENCRYPTION_KEY;
  return Boolean(process.env[cfg.clientIdEnv] && process.env[cfg.clientSecretEnv] && key && key.length >= 32);
}

export function callbackUrl(id: OAuthProviderId) {
  const cfg = OAUTH_PROVIDERS[id];
  return process.env.BETTER_AUTH_URL
    ? new URL(cfg.callbackPath, process.env.BETTER_AUTH_URL).toString()
    : "https://samura-ai.vercel.app" + cfg.callbackPath;
}

export function authorizeUrl(id: OAuthProviderId, state: string) {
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
