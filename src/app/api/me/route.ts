import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";

export const runtime = "nodejs";

// Provider-neutral session probe for the client, whichever sign-in provider
// (Clerk or Better Auth) issued the current session.
export async function GET() {
  const session = await getSession().catch(() => null);
  return NextResponse.json(
    { user: session?.user ?? null },
    { headers: { "Cache-Control": "no-store" } },
  );
}
