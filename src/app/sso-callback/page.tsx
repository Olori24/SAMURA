"use client";

import { HandleSSOCallback } from "@clerk/nextjs";
import { useRouter } from "next/navigation";

// Clerk v7 / Core 3 callback for signIn.sso(). AuthenticateWithRedirectCallback
// was the Core 2 component; HandleSSOCallback finalizes the session and
// handles transfer and Protect challenges on the way back from Google.
export default function SsoCallbackPage() {
  const router = useRouter();
  return (
    <main className="flex min-h-dvh items-center justify-center px-5">
      <p role="status" className="text-sm text-slate-300">Completing secure sign in...</p>
      <HandleSSOCallback
        navigateToApp={({ decorateUrl }) => {
          const destination = decorateUrl("/chat");
          if (destination.startsWith("http")) {
            window.location.href = destination;
            return;
          }
          router.replace(destination);
        }}
        navigateToSignIn={() => router.replace("/login")}
        navigateToSignUp={() => router.replace("/login")}
      />
    </main>
  );
}
