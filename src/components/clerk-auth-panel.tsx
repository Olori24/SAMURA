"use client";

import { useState } from "react";
import { ClerkLoaded, ClerkLoading, SignIn, SignUp } from "@clerk/nextjs";

// Rendered on /login only when a Clerk publishable key is configured (the
// ClerkProvider in the root layout is present in exactly that case).
export default function ClerkAuthPanel() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  return (
    <div className="samura-clerk-panel relative z-10 flex w-full flex-col items-center gap-4 [touch-action:manipulation]">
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
