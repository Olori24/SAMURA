"use client";

import { useState } from "react";
import { SignIn, SignUp } from "@clerk/nextjs";

// Rendered on /login only when a Clerk publishable key is configured (the
// ClerkProvider in the root layout is present in exactly that case).
export default function ClerkAuthPanel() {
  const [mode, setMode] = useState<"login" | "signup">("login");
  return (
    <div className="flex flex-col items-center gap-4">
      {mode === "login" ? (
        <SignIn routing="hash" fallbackRedirectUrl="/chat" />
      ) : (
        <SignUp routing="hash" fallbackRedirectUrl="/chat" />
      )}
      <p className="text-center text-sm text-slate-400">
        {mode === "signup" ? "Already have an account?" : "New to SAMURA?"}{" "}
        <button
          onClick={() => setMode(mode === "signup" ? "login" : "signup")}
          className="font-semibold text-[var(--accent)] hover:underline"
        >
          {mode === "signup" ? "Sign in" : "Create account"}
        </button>
      </p>
    </div>
  );
}
