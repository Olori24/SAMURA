-- Links a Clerk identity to the existing local user row so switching the
-- sign-in provider to Clerk preserves every user-owned record.
-- Idempotent: safe to run on every production build.
ALTER TABLE public."user" ADD COLUMN IF NOT EXISTS clerk_user_id text;
CREATE UNIQUE INDEX IF NOT EXISTS user_clerk_user_id_unique
  ON public."user" (clerk_user_id);
