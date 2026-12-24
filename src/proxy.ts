import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { clerkMiddleware } from "@clerk/nextjs/server";
import { isClerkConfigured } from "@/lib/clerk-config";

function configuredPostHogOrigin(): string | null {
  const configuredHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  if (!configuredHost) return null;

  try {
    const url = new URL(configuredHost);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

function createContentSecurityPolicy(nonce: string): string {
  const connectSources = new Set([
    "'self'",
    "https://api.github.com",
    "https://o4511782206963712.ingest.us.sentry.io",
  ]);
  const posthogOrigin = configuredPostHogOrigin();
  if (posthogOrigin) connectSources.add(posthogOrigin);
  const clerk = isClerkConfigured();
  if (clerk) {
    // Clerk documented CSP hosts. The embedded SignIn component also loads
    // Cloudflare Turnstile and Clerk Protect; without these hosts the card
    // renders as an empty iframe on preview domains.
    connectSources.add("https://*.clerk.accounts.dev");
    connectSources.add("https://*.clerk.com");
    connectSources.add("https://*.protect.clerk.com:*");
    connectSources.add("https://clerk-telemetry.com");
    connectSources.add("https://*.clerk-telemetry.com");
    connectSources.add("https://challenges.cloudflare.com");
  }

  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    `form-action 'self' https://github.com${clerk ? " https://accounts.google.com https://*.clerk.accounts.dev https://*.clerk.com" : ""}`,
    "img-src 'self' data: https:",
    "font-src 'self' data: https://fonts.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${clerk ? " https://*.clerk.accounts.dev https://*.clerk.com https://*.protect.clerk.com https://challenges.cloudflare.com" : ""}`,
    `connect-src ${Array.from(connectSources).join(" ")}`,
    ...(clerk ? ["frame-src 'self' https://*.clerk.accounts.dev https://*.clerk.com https://*.protect.clerk.com https://challenges.cloudflare.com", "worker-src 'self' blob:"] : []),
    "upgrade-insecure-requests",
  ].join("; ");
}

function cspProxy(request: NextRequest) {
  const nonce = randomBytes(16).toString("base64");
  const contentSecurityPolicy = createContentSecurityPolicy(nonce);

  // Next.js reads the request CSP to nonce its framework-generated scripts.
  // Forward the nonce separately for any application-owned script elements.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("Content-Security-Policy", contentSecurityPolicy);
  requestHeaders.set("x-nonce", nonce);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });
  response.headers.set("Content-Security-Policy", contentSecurityPolicy);
  return response;
}

// Clerk middleware runs only when Clerk keys are configured; otherwise the
// CSP proxy alone serves, exactly as before.
const withClerk = clerkMiddleware((_auth, request) => cspProxy(request));
export function proxy(request: NextRequest, event: Parameters<typeof withClerk>[1]) {
  return isClerkConfigured() ? withClerk(request, event) : cspProxy(request);
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico).*)",
    },
    "/__clerk/:path*",
  ],
};
