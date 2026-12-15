import "server-only";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { users } from "@/db/schema";
import { auth } from "@/lib/auth";
import { isClerkConfigured } from "@/lib/clerk-config";
import { decideUserMapping } from "@/lib/user-mapping";

export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
};

export type Session = { user: SessionUser } | null;

// Single session entry point for every API route. When Clerk keys are
// configured, Clerk is the sign-in provider and its identity is mapped onto
// the existing local user row (see user-mapping.ts), so all user-owned data
// is preserved. Until keys exist, the Better Auth session is used unchanged.
export async function getSession(): Promise<Session> {
  if (isClerkConfigured()) {
    const clerkSession = await getClerkSession().catch((error) => {
      console.error("[session] Clerk session resolution failed.", error instanceof Error ? error.message : "unknown");
      return null;
    });
    if (clerkSession) return clerkSession;
    // No Clerk session: still honour a live Better Auth session during the
    // transition so nobody signed in before the switch is kicked out.
  }
  const session = await auth.api.getSession({ headers: await headers() }).catch(() => null);
  if (!session?.user) return null;
  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name ?? null,
      image: session.user.image ?? null,
    },
  };
}

async function getClerkSession(): Promise<Session> {
  const { auth: clerkAuth, clerkClient } = await import("@clerk/nextjs/server");
  const { userId: clerkUserId } = await clerkAuth();
  if (!clerkUserId) return null;

  const client = await clerkClient();
  const clerkUser = await client.users.getUser(clerkUserId);
  const primaryEmail = clerkUser.emailAddresses.find(
    (entry) => entry.id === clerkUser.primaryEmailAddressId,
  ) ?? clerkUser.emailAddresses[0];
  if (!primaryEmail) return null;

  const email = primaryEmail.emailAddress.toLowerCase();
  const emailVerified = primaryEmail.verification?.status === "verified";
  const name = [clerkUser.firstName, clerkUser.lastName].filter(Boolean).join(" ") || null;
  const image = clerkUser.imageUrl ?? null;

  const db = getDb();
  const [byClerkId] = await db
    .select({ id: users.id, email: users.email, clerkUserId: users.clerkUserId })
    .from(users)
    .where(eq(users.clerkUserId, clerkUserId))
    .limit(1);
  const [byEmail] = byClerkId
    ? [undefined]
    : await db
        .select({ id: users.id, email: users.email, clerkUserId: users.clerkUserId })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);

  const decision = decideUserMapping(
    { clerkUserId, email, emailVerified },
    byClerkId ?? null,
    byEmail ?? null,
  );

  if (decision.action === "use-linked") {
    return { user: { id: decision.userId, email, name, image } };
  }
  if (decision.action === "link-by-email") {
    await db
      .update(users)
      .set({ clerkUserId, emailVerified: true, updatedAt: new Date() })
      .where(eq(users.id, decision.userId));
    return { user: { id: decision.userId, email, name, image } };
  }
  const id = randomUUID();
  await db.insert(users).values({
    id,
    name,
    email,
    emailVerified,
    image,
    clerkUserId,
  });
  return { user: { id, email, name, image } };
}
