import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { getConnectorRegistry } from "@/lib/connectors/registry";

export const runtime = "nodejs";

export async function GET() {
  if (!isRuntimeConfigured()) {
    return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503 });
  }

  const session = await getSession().catch(() => null);
  if (!session?.user) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  return NextResponse.json(
    { connectors: getConnectorRegistry() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
