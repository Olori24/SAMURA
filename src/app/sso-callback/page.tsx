"use client";

import { AuthenticateWithRedirectCallback } from "@clerk/nextjs";

// Completes the Google OAuth redirect started on /login.
export default function SsoCallbackPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-5">
      <p role="status" className="text-sm text-slate-300">Completing secure sign in...</p>
      <AuthenticateWithRedirectCallback signInFallbackRedirectUrl="/chat" signUpFallbackRedirectUrl="/chat" />
    </main>
  );
}
