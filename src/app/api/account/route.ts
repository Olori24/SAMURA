import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { users } from "@/db/schema";
import { withUserTransaction } from "@/db/user-transaction";
import { body, noStore, rate, requireUser, unavailable } from "@/lib/workspace-api";
export const runtime = "nodejs";
const deleteSchema = z.object({ confirm: z.literal("DELETE MY ACCOUNT") }).strict();
export async function DELETE(request: Request) {
  const authResult = await requireUser("Account"); if ("error" in authResult) return authResult.error;
  const limited = await rate(authResult.user.id, "account-delete", 3); if (limited) return limited;
  const parsedBody = await body(request, 4096); if ("error" in parsedBody) return parsedBody.error;
  if (!deleteSchema.safeParse(parsedBody.value).success) {
    return NextResponse.json({ error: "Send confirm as DELETE MY ACCOUNT to delete your account." }, { status: 400 });
  }
  try {
    const deleted = await withUserTransaction(authResult.user.id, async (tx) => {
      const [row] = await tx.delete(users).where(eq(users.id, authResult.user.id)).returning({ id: users.id });
      return row ?? null;
    });
    if (!deleted) return NextResponse.json({ error: "Account not found." }, { status: 404 });
    return NextResponse.json({ deleted: true }, noStore);
  } catch { return unavailable("Could not delete account."); }
}
