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
