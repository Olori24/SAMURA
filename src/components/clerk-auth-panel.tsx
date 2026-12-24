"use client";

import { useEffect, useState } from "react";
import { ClerkLoaded, ClerkLoading, SignIn, SignUp, useSignIn } from "@clerk/nextjs";

// Rendered on /login only when Clerk is configured on the server (both keys
// valid, the same check the root layout ClerkProvider and proxy CSP use).
//
// The Google button is first-party markup rendered unconditionally, outside
// <ClerkLoaded>. Previously it sat inside <ClerkLoaded>, so when Clerk JS
// failed to initialise on a preview domain the whole panel stayed blank with
// no button, no error and no way forward. Now the button is in the
// server-rendered HTML, enables when Clerk is ready, and after an honest
// timeout shows a retry plus the production sign-in link.
const CLERK_LOAD_TIMEOUT_MS = 8000;

function GoogleButton() {
  const { signIn, fetchStatus } = useSignIn();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [timedOut, setTimedOut] = useState(false);
  const ready = Boolean(signIn);

  useEffect(() => {
    if (ready) return;
    const timer = setTimeout(() => setTimedOut(true), CLERK_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [ready]);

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
        disabled={!ready || fetchStatus === "fetching" || busy}
        aria-busy={!ready && !timedOut}
        className="flex min-h-12 w-full items-center justify-center gap-3 rounded-xl bg-white px-4 py-3.5 font-semibold text-slate-900 transition hover:bg-emerald-50 disabled:opacity-60"
      >
        <span aria-hidden="true" className="grid h-6 w-6 place-items-center rounded-full border border-slate-300 text-sm font-bold">G</span>
        {busy ? "Opening Google..." : "Continue with Google"}
      </button>
      {!ready && !timedOut && (
        <p role="status" className="mt-3 text-center text-sm text-slate-400">Loading secure sign in...</p>
      )}
      {!ready && timedOut && (
        <div role="alert" className="mt-3 rounded-xl border border-amber-300/25 bg-amber-300/10 p-4 text-center text-sm leading-6 text-amber-100">
          <p>Secure sign in did not load on this domain. This can happen on preview deployments that Clerk has not authorised yet.</p>
          <p className="mt-3 flex flex-wrap items-center justify-center gap-3">
            <button type="button" onClick={() => window.location.reload()} className="min-h-12 rounded-lg border border-amber-200/40 px-4 font-semibold hover:bg-amber-200/10">Retry</button>
            <a href="https://samura-ai.vercel.app/login" className="inline-flex min-h-12 items-center rounded-lg bg-white px-4 font-semibold text-slate-900 hover:bg-emerald-50">Open production sign in</a>
          </p>
        </div>
      )}
      {error && <p role="alert" className="mt-3 rounded-xl border border-red-400/20 bg-red-400/10 p-3 text-center text-sm text-red-200">{error}</p>}
    </div>
  );
}

export default function ClerkAuthPanel() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  return (
    <div className="samura-clerk-panel relative z-10 flex w-full flex-col items-center gap-4 [touch-action:manipulation]">
      <GoogleButton />
      <ClerkLoading><div role="status" className="w-full rounded-3xl border border-white/10 bg-[var(--surface)] p-9 text-center text-sm text-slate-300">Loading secure sign in...</div></ClerkLoading>
      <ClerkLoaded>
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
