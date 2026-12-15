// Pure decision logic for mapping a Clerk identity onto the existing local
// "user" row, so conversations, projects and every other user-owned record
// keep pointing at the same local user id after the sign-in provider changes.
//
// Rules, in order:
// 1. A local row already linked to this Clerk user id wins.
// 2. Otherwise a local row with the same email is linked (data preserved),
//    but only when Clerk reports that email as verified and the row is not
//    already linked to a different Clerk identity.
// 3. Otherwise a fresh local row is created for the Clerk identity.

export type LocalUserRow = {
  id: string;
  email: string;
  clerkUserId: string | null;
};

export type ClerkIdentity = {
  clerkUserId: string;
  email: string;
  emailVerified: boolean;
};

export type MappingDecision =
  | { action: "use-linked"; userId: string }
  | { action: "link-by-email"; userId: string }
  | { action: "create" };

export function decideUserMapping(
  identity: ClerkIdentity,
  byClerkId: LocalUserRow | null,
  byEmail: LocalUserRow | null,
): MappingDecision {
  if (byClerkId) return { action: "use-linked", userId: byClerkId.id };
  if (
    byEmail &&
    identity.emailVerified &&
    byEmail.email.toLowerCase() === identity.email.toLowerCase() &&
    (byEmail.clerkUserId === null || byEmail.clerkUserId === identity.clerkUserId)
  ) {
    return { action: "link-by-email", userId: byEmail.id };
  }
  return { action: "create" };
}
