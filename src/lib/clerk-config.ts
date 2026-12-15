// Clerk is the sign-in provider when both keys are configured in the
// deployment environment. Until then the existing Better Auth email/password
// flow stays active, so deploying this code without keys cannot lock anyone
// out. Adding the two environment variables and redeploying switches sign-in
// to Clerk; removing them switches back. See docs/CLERK-SETUP.md.

export function clerkPublishableKey(): string | undefined {
  const key = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  return key && key.startsWith("pk_") ? key : undefined;
}

export function isClerkConfigured(): boolean {
  const secret = process.env.CLERK_SECRET_KEY;
  return Boolean(clerkPublishableKey() && secret && secret.startsWith("sk_"));
}
