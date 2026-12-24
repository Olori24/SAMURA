import { afterEach, describe, expect, it, vi } from "vitest";
import { clerkPublishableKey, isClerkConfigured } from "./clerk-config";

afterEach(() => vi.unstubAllEnvs());

describe("clerk config", () => {
  it("is off when keys are missing, so email/password fallback stays active", () => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "");
    vi.stubEnv("CLERK_SECRET_KEY", "");
    expect(clerkPublishableKey()).toBeUndefined();
    expect(isClerkConfigured()).toBe(false);
  });
  it("needs both keys before Clerk/Google sign-in is active", () => {
    vi.stubEnv("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY", "pk_test_example");
    vi.stubEnv("CLERK_SECRET_KEY", "");
    expect(isClerkConfigured()).toBe(false);
    vi.stubEnv("CLERK_SECRET_KEY", "sk_test_example");
    expect(isClerkConfigured()).toBe(true);
  });
});

describe("clerk CSP hosts", () => {
  it("allows Clerk, Protect and Turnstile hosts so SignIn is not an empty iframe", async () => {
    const { readFileSync } = await import("node:fs");
    const proxy = readFileSync(new URL("../proxy.ts", import.meta.url), "utf8");
    for (const host of [
      "https://*.clerk.accounts.dev",
      "https://*.protect.clerk.com",
      "https://challenges.cloudflare.com",
      "frame-src 'self'",
    ]) expect(proxy).toContain(host);
  });
});

describe("clerk auth panel fallback", () => {
  it("renders the Google button outside ClerkLoaded with a timeout fallback", async () => {
    const { readFileSync } = await import("node:fs");
    const panel = readFileSync(new URL("../components/clerk-auth-panel.tsx", import.meta.url), "utf8");
    const buttonIndex = panel.indexOf("<GoogleButton />");
    const loadedIndex = panel.lastIndexOf("<ClerkLoaded>");
    expect(buttonIndex).toBeGreaterThan(-1);
    expect(loadedIndex).toBeGreaterThan(buttonIndex);
    expect(panel).toContain("Continue with Google");
    expect(panel).toContain("CLERK_LOAD_TIMEOUT_MS");
    expect(panel).toContain("Open production sign in");
    expect(panel).toContain("Retry");
  });
  it("decides Clerk on the server with the both-keys check", async () => {
    const { readFileSync } = await import("node:fs");
    const page = readFileSync(new URL("../app/login/page.tsx", import.meta.url), "utf8");
    expect(page).toContain("isClerkConfigured()");
    expect(page).not.toContain("NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY");
  });
});

describe("google sso start", () => {
  it("surfaces Clerk v7 sso errors instead of staying busy", async () => {
    const { readFileSync } = await import("node:fs");
    const panel = readFileSync(new URL("../components/clerk-auth-panel.tsx", import.meta.url), "utf8");
    expect(panel).toContain("result.error");
    expect(panel).toContain("describeClerkError(result.error)");
    expect(panel).toContain("GOOGLE_START_TIMEOUT_MS");
    expect(panel).toContain("redirectCallbackUrl: `${origin}/sso-callback`");
    expect(panel).toContain("did not redirect");
  });
  it("uses the Clerk v7 HandleSSOCallback on the callback route", async () => {
    const { readFileSync } = await import("node:fs");
    const page = readFileSync(new URL("../app/sso-callback/page.tsx", import.meta.url), "utf8");
    expect(page).toContain("HandleSSOCallback");
    expect(page).not.toContain("AuthenticateWithRedirectCallback signInFallbackRedirectUrl");
    expect(page).toContain("navigateToApp");
  });
});
