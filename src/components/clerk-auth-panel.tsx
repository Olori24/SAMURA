"use client";

import { useState } from "react";
import { ClerkLoaded, ClerkLoading, SignIn, SignUp, useSignIn } from "@clerk/nextjs";

// Rendered on /login only when a Clerk publishable key is configured (the
// ClerkProvider in the root layout is present in exactly that case).
// The Google button is first-party markup using Clerk's OAuth redirect flow,
// so Google sign-in stays visible and usable even if Clerk's embedded
// component iframe fails to render on a preview domain.
function GoogleButton() {
  const { signIn, fetchStatus } = useSignIn();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function continueWithGoogle() {
    if (!signIn) return;
    setBusy(true); setError("");
    try {
      await signIn.sso({
        strategy: "oauth_google",
        redirectUrl: "/chat",
        redirectCallbackUrl: "/sso-callback",
      });
    } catch {
      setBusy(false);
      setError("Google sign-in could not start. Please try again.");
    }
  }
  return (
    <div className="w-full max-w-md">
      <button
        type="button"
        onClick={continueWithGoogle}
        disabled={fetchStatus === "fetching" || busy}
        className="flex min-h-12 w-full items-center justify-center gap-3 rounded-xl bg-white px-4 py-3.5 font-semibold text-slate-900 transition hover:bg-emerald-50 disabled:opacity-60"
      >
        <span aria-hidden="true" className="grid h-6 w-6 place-items-center rounded-full border border-slate-300 text-sm font-bold">G</span>
        {busy ? "Opening Google..." : "Continue with Google"}
      </button>
      {error && <p role="alert" className="mt-3 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-center text-sm text-red-200">{error}</p>}
    </div>
  );
}

export default function ClerkAuthPanel() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  return (
    <div className="samura-clerk-panel relative z-10 flex w-full flex-col items-center gap-4 [touch-action:manipulation]">
      <ClerkLoading><div role="status" className="w-full rounded-3xl border border-white/10 bg-[var(--surface)] p-9 text-center text-sm text-slate-300">Loading secure sign in...</div></ClerkLoading>
      <ClerkLoaded>
      <GoogleButton />
      {mode === "login" ? (
        <SignIn routing="hash" fallbackRedirectUrl="/chat" />
      ) : (
        <SignUp routing="hash" fallbackRedirectUrl="/chat" />
      )}
      <p className="text-center text-sm text-slate-400">
        {mode === "signup" ? "Already have an account?" : "New to SAMURA?"}{" "}
        <button
          onClick={() => setMode(mode === "signup" ? "login" : "signup")}
          type="button" className="min-h-12 px-3 font-semibold text-[var(--accent)] hover:underline [touch-action:manipulation]"
        >
          {mode === "signup" ? "Sign in" : "Create account"}
        </button>
      </p>
      </ClerkLoaded>
    </div>
  );
}
