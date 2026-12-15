import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { assistants, conversations, memories, messages, projects, scheduledTasks, usageRecords, userDocuments, users } from "@/db/schema";
import { withUserTransaction } from "@/db/user-transaction";
import { rate, requireUser, unavailable } from "@/lib/workspace-api";
export const runtime = "nodejs";
export async function GET() {
  const authResult = await requireUser("Account export"); if ("error" in authResult) return authResult.error;
  const limited = await rate(authResult.user.id, "account-export", 5); if (limited) return limited;
  try {
    const data = await withUserTransaction(authResult.user.id, async (tx) => {
      const [profile] = await tx.select({ id: users.id, name: users.name, email: users.email, createdAt: users.createdAt })
        .from(users).where(eq(users.id, authResult.user.id)).limit(1);
      return {
        exportedAt: new Date().toISOString(), profile,
        projects: await tx.select().from(projects).where(eq(projects.userId, authResult.user.id)).limit(1000),
        assistants: await tx.select().from(assistants).where(eq(assistants.userId, authResult.user.id)).limit(1000),
        memories: await tx.select().from(memories).where(eq(memories.userId, authResult.user.id)).limit(1000),
        scheduledTasks: await tx.select().from(scheduledTasks).where(eq(scheduledTasks.userId, authResult.user.id)).limit(1000),
        conversations: await tx.select().from(conversations).where(eq(conversations.userId, authResult.user.id)).limit(1000),
        messages: await tx.select().from(messages).where(eq(messages.userId, authResult.user.id)).limit(10000),
        documents: await tx.select().from(userDocuments).where(eq(userDocuments.userId, authResult.user.id)).limit(1000),
        usage: await tx.select().from(usageRecords).where(eq(usageRecords.userId, authResult.user.id)).limit(10000),
      };
    });
    return new NextResponse(JSON.stringify(data, null, 2), {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store",
        "Content-Disposition": "attachment; filename=\"samura-account-export.json\"" },
    });
  } catch { return unavailable("Could not export account data."); }
}
