import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { authorizeUrl, callbackUrl, oauthConfigured, vercelIntegrationConfigured } from "./oauth-providers";

describe("connector OAuth login providers", () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  it("builds a Sign in with Vercel PKCE authorize URL", () => {
    vi.stubEnv("VERCEL_CLIENT_ID", "client-123");
    const url = new URL(authorizeUrl("vercel", "state-abc", { codeChallenge: "challenge-xyz", nonce: "nonce-1" }));
    expect(url.origin + url.pathname).toBe("https://vercel.com/oauth/authorize");
    expect(url.searchParams.get("client_id")).toBe("client-123");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe("openid email profile offline_access");
    expect(url.searchParams.get("code_challenge")).toBe("challenge-xyz");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("nonce")).toBe("nonce-1");
    expect(url.searchParams.get("redirect_uri")).toContain("/api/connectors/vercel/callback");
  });
  it("prefers the Integrations Console install flow when configured", () => {
    vi.stubEnv("SAMURA_CONNECTOR_ENCRYPTION_KEY", "x".repeat(40));
    vi.stubEnv("VERCEL_INTEGRATION_CLIENT_ID", "icfg-client");
    vi.stubEnv("VERCEL_INTEGRATION_CLIENT_SECRET", "secret");
    vi.stubEnv("VERCEL_INTEGRATION_SLUG", "samura-ai");
    expect(vercelIntegrationConfigured()).toBe(true);
    expect(oauthConfigured("vercel")).toBe(true);
    const url = new URL(authorizeUrl("vercel", "state-abc"));
    expect(url.origin + url.pathname).toBe("https://vercel.com/integrations/samura-ai/new");
    expect(url.searchParams.get("state")).toBe("state-abc");
    expect(url.searchParams.get("scope")).toBeNull();
    vi.stubEnv("VERCEL_INTEGRATION_SLUG", "Bad Slug!");
    expect(vercelIntegrationConfigured()).toBe(false);
  });
  it("gates Vercel on client credentials plus encryption key", () => {
    vi.stubEnv("VERCEL_CLIENT_ID", "");
    vi.stubEnv("VERCEL_CLIENT_SECRET", "");
    vi.stubEnv("SAMURA_CONNECTOR_ENCRYPTION_KEY", "x".repeat(40));
    expect(oauthConfigured("vercel")).toBe(false);
    vi.stubEnv("VERCEL_CLIENT_ID", "id");
    vi.stubEnv("VERCEL_CLIENT_SECRET", "secret");
    expect(oauthConfigured("vercel")).toBe(true);
  });
  it("uses provider callback paths", () => {
    expect(callbackUrl("vercel")).toContain("/api/connectors/vercel/callback");
    expect(callbackUrl("google-drive")).toContain("/api/connectors/google-drive/callback");
    expect(callbackUrl("slack")).toContain("/api/connectors/slack/callback");
  });
});
