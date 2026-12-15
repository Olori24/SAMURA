import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { isClerkConfigured } from "@/lib/clerk-config";

export const runtime = "nodejs";

// Revokes whichever provider session is active. Clerk sessions are revoked
// server-side; the client then hard-navigates to /login so Clerk's client
// state resets too.
export async function POST() {
  if (isClerkConfigured()) {
    try {
      const { auth: clerkAuth, clerkClient } = await import("@clerk/nextjs/server");
      const { sessionId } = await clerkAuth();
      if (sessionId) {
        const client = await clerkClient();
        await client.sessions.revokeSession(sessionId);
      }
    } catch (error) {
      console.error("[sign-out] Clerk revoke failed.", error instanceof Error ? error.message : "unknown");
    }
  }
  await auth.api.signOut({ headers: await headers() }).catch(() => null);
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
