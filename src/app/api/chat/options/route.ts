import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { withUserTransaction } from "@/db/user-transaction";
import { accounts, projects } from "@/db/schema";
import { getSession } from "@/lib/session";
import { getServerEnv } from "@/lib/env";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { getChatModelOptions } from "@/lib/ai/provider-config";
import { connectorGrounding } from "@/lib/chat-tools";

export const runtime = "nodejs";

/**
 * Composer options grounded before the first render: configured models
 * only, whether web research can run, live connector state and the
 * user's projects. No secret values, only presence.
 */
export async function GET() {
  if (!isRuntimeConfigured()) {
    return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  const session = await getSession().catch(() => null);
  const user = session?.user;
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401, headers: { "Cache-Control": "no-store" } });

  const env = getServerEnv();
  let models: ReturnType<typeof getChatModelOptions> = [];
  try {
    models = getChatModelOptions(env);
  } catch {
    models = [];
  }
  const researchAvailable = Boolean(
    env.SAMURA_WEB_SEARCH_API_KEY || (env.GEMINI_API_KEY && env.SAMURA_GEMINI_GROUNDING_ENABLED),
  );

  const grounded = await withUserTransaction(user.id, async (tx) => {
    const connectorRows = await tx.select({ providerId: accounts.providerId }).from(accounts)
      .where(eq(accounts.userId, user.id));
    const projectRows = await tx.select({ id: projects.id, name: projects.name }).from(projects)
      .where(eq(projects.userId, user.id)).orderBy(desc(projects.updatedAt)).limit(50);
    return {
      connectors: connectorGrounding(connectorRows.map((row) => row.providerId)),
      projects: projectRows,
    };
  }).catch(() => ({
    connectors: connectorGrounding(null),
    projects: [] as Array<{ id: string; name: string }>,
  }));

  return NextResponse.json(
    { models, researchAvailable, connectors: grounded.connectors, projects: grounded.projects },
    { headers: { "Cache-Control": "no-store" } },
  );
}
