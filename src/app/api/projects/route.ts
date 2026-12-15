import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { projects } from "@/db/schema";
import { withUserTransaction } from "@/db/user-transaction";
import { body, noStore, rate, requireUser, unavailable } from "@/lib/workspace-api";
export const runtime = "nodejs";
const createSchema = z.object({ name: z.string().trim().min(1).max(120), description: z.string().max(2000).default(""), instructions: z.string().max(8000).default("") }).strict();
export async function GET() {
  const authResult = await requireUser("Project"); if ("error" in authResult) return authResult.error;
  try {
    const rows = await withUserTransaction(authResult.user.id, async (tx) => tx.select().from(projects).where(eq(projects.userId, authResult.user.id)).orderBy(desc(projects.updatedAt)).limit(100));
    return NextResponse.json({ projects: rows }, noStore);
  } catch { return unavailable("Could not load projects."); }
}
export async function POST(request: Request) {
  const authResult = await requireUser("Project"); if ("error" in authResult) return authResult.error;
  const limited = await rate(authResult.user.id, "projects-create", 30); if (limited) return limited;
  const parsedBody = await body(request); if ("error" in parsedBody) return parsedBody.error;
  const parsed = createSchema.safeParse(parsedBody.value);
  if (!parsed.success) return NextResponse.json({ error: "Invalid project details." }, { status: 400 });
  try {
    const created = await withUserTransaction(authResult.user.id, async (tx) => {
      const [row] = await tx.insert(projects).values({ userId: authResult.user.id, ...parsed.data }).returning();
      return row;
    });
    return NextResponse.json({ project: created }, { status: 201, ...noStore });
  } catch { return unavailable("Could not create project."); }
}
