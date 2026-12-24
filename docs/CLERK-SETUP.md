# Clerk sign-in setup for SAMURA AI

Clerk is the sign-in provider when its two keys are configured. Until then
the existing Better Auth email/password flow stays active, so this code is
safe to deploy before keys exist. Adding the keys and redeploying switches
sign-in to Clerk; removing them switches back. No user data is lost either
way: on first Clerk sign-in, an existing local account with the same
verified email is linked to the Clerk identity and keeps all of its
conversations, projects, memories and documents.

## One-time setup (account owner)

1. Go to https://dashboard.clerk.com and create an application named
   "SAMURA AI" (free tier is enough; no payment needed).
2. In the Clerk dashboard, under **Configure > Email, phone, username**,
   keep **Email address** enabled as an identifier and verification method.
   Add Google or other social providers only if wanted.
3. Under **API Keys**, copy the **Publishable key** (`pk_...`) and the
   **Secret key** (`sk_...`). Never paste the secret key into chat or code.
4. In Vercel, open the **samura-ai** project, **Settings > Environment
   Variables**, and add for **Production and Preview**:
   - `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` = the publishable key
   - `CLERK_SECRET_KEY` = the secret key
5. Preview deployments need both keys too. Without them a preview silently falls back to email/password with no Google button, which looks like broken login. Add the same two variables with the Preview target (all preview branches, or the exact branch being tested), then redeploy the preview and confirm Continue with Google appears on /login before asking anyone to sign in there.
6. Redeploy production (or merge the Clerk pull request, which deploys).
   The production build applies migration `0007_clerk_user_link.sql`
   (adds the nullable `clerk_user_id` column) before the new code serves.
7. Verify: open https://samura-ai.vercel.app/login, sign in with Clerk
   using the same email as the existing SAMURA account, and confirm the
   existing conversations are present. Sign out and back in once.

## How it works

- `src/lib/clerk-config.ts` decides whether Clerk is active (both keys
  present and well-formed).
- `src/proxy.ts` runs `clerkMiddleware` only when Clerk is active and adds
  Clerk domains to the Content Security Policy in that case.
- `src/app/layout.tsx` wraps the app in `ClerkProvider` only when a
  publishable key exists; `/login` shows Clerk's SignIn/SignUp components
  in that case and the existing form otherwise.
- `src/lib/session.ts` is the single session entry point for every API
  route. With Clerk active it maps the Clerk identity onto the local user
  row (`src/lib/user-mapping.ts`): already-linked row first, then link by
  verified email, then create a fresh row. A live Better Auth session is
  still honoured during the transition.
- Sign-out revokes the Clerk session server-side via
  `/api/session/sign-out` and hard-navigates to `/login`.

## Rollback

Remove the two Clerk environment variables in Vercel and redeploy. Better
Auth sign-in returns immediately; the `clerk_user_id` column is additive
and harmless to the old flow.
