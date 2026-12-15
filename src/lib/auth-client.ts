"use client";

import { useEffect, useState } from "react";
import { createAuthClient } from "better-auth/react";

// Better Auth client remains for the email/password fallback flow used until
// Clerk keys are configured. Session reads and sign-out go through the
// provider-neutral /api/me and /api/session/sign-out endpoints so the UI
// works identically under either provider.
const betterAuthClient = createAuthClient({
  baseURL: typeof window !== "undefined" ? window.location.origin : process.env.BETTER_AUTH_URL,
});

export type ClientSessionUser = {
  id: string;
  email: string;
  name: string | null;
  image: string | null;
};

function useSession() {
  const [data, setData] = useState<{ user: ClientSessionUser } | null>(null);
  const [isPending, setIsPending] = useState(true);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/me", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { user: null }))
      .then((body: { user: ClientSessionUser | null }) => {
        if (!cancelled) setData(body.user ? { user: body.user } : null);
      })
      .catch(() => {
        if (!cancelled) setData(null);
      })
      .finally(() => {
        if (!cancelled) setIsPending(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return { data, isPending };
}

async function signOut() {
  await fetch("/api/session/sign-out", { method: "POST" }).catch(() => null);
}

export const authClient = {
  useSession,
  signOut,
  signIn: betterAuthClient.signIn,
  signUp: betterAuthClient.signUp,
  requestPasswordReset: betterAuthClient.requestPasswordReset,
  resetPassword: betterAuthClient.resetPassword,
};
