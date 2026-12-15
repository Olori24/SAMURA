import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { memories } from "@/db/schema";
import { withUserTransaction } from "@/db/user-transaction";
import { body, noStore, rate, requireUser, unavailable } from "@/lib/workspace-api";
export const runtime = "nodejs";
const createSchema = z.object({ content: z.string().trim().min(1).max(2000), enabled: z.boolean().default(true) }).strict();
export async function GET() {
  const authResult = await requireUser("Memory"); if ("error" in authResult) return authResult.error;
  try {
    const rows = await withUserTransaction(authResult.user.id, async (tx) => tx.select().from(memories).where(eq(memories.userId, authResult.user.id)).orderBy(desc(memories.updatedAt)).limit(100));
    return NextResponse.json({ memories: rows }, noStore);
  } catch { return unavailable("Could not load memories."); }
}
export async function POST(request: Request) {
  const authResult = await requireUser("Memory"); if ("error" in authResult) return authResult.error;
  const limited = await rate(authResult.user.id, "memories-create", 30); if (limited) return limited;
  const parsedBody = await body(request); if ("error" in parsedBody) return parsedBody.error;
  const parsed = createSchema.safeParse(parsedBody.value);
  if (!parsed.success) return NextResponse.json({ error: "Invalid memory details." }, { status: 400 });
  try {
    const created = await withUserTransaction(authResult.user.id, async (tx) => {
      const [row] = await tx.insert(memories).values({ userId: authResult.user.id, ...parsed.data }).returning();
      return row;
    });
    return NextResponse.json({ memory: created }, { status: 201, ...noStore });
  } catch { return unavailable("Could not create memory."); }
}
