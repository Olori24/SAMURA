import LoginClient from "./login-client";
import { isClerkConfigured } from "@/lib/clerk-config";

// Decide on the server with the same both-keys check the root layout
// (ClerkProvider) and proxy (Clerk CSP hosts) use. Reading only the
// publishable key in the browser could render the Clerk panel without a
// provider, which left /login as a blank card on preview deployments.
export default function LoginPage() {
  return <LoginClient clerkEnabled={isClerkConfigured()} />;
}
