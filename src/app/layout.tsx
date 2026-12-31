import type { Metadata, Viewport } from "next";
import "./globals.css";
import PwaInstall from "@/components/pwa-install";
import MobileTabBar from "@/components/mobile-tab-bar";
import PostHogIdentity from "@/components/posthog-identity";
import { ClerkProvider } from "@clerk/nextjs";
import { clerkPublishableKey } from "@/lib/clerk-config";

// A request-specific CSP nonce requires dynamic rendering; static prerendered
// HTML cannot carry the per-request nonce used by the response policy.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "SAMURA AI: Intelligence, built with integrity",
  description: "An independent AI platform focused on useful intelligence, trustworthy engineering, and research.",
  applicationName: "SAMURA AI",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, statusBarStyle: "black-translucent", title: "SAMURA" },
  icons: { icon: [{ url: "/favicon.svg", type: "image/svg+xml" }, { url: "/icons/samura-192.svg", type: "image/svg+xml" }], apple: [{ url: "/icons/samura-192.svg" }] },
};
export const viewport: Viewport = { themeColor: "#041f16", width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const publishableKey = clerkPublishableKey();
  const body = <>{children}<MobileTabBar /><PostHogIdentity /><div className="samura-pwa pointer-events-none fixed z-40 [&_button]:pointer-events-auto [&_a]:pointer-events-auto rounded-full border border-white/10 bg-[#080b12]/95 p-1.5 shadow-2xl backdrop-blur"><PwaInstall /></div></>;
  return <html lang="en"><body>{publishableKey ? <ClerkProvider publishableKey={publishableKey} signInUrl="/login" signUpUrl="/login" signInFallbackRedirectUrl="/chat" signUpFallbackRedirectUrl="/chat">{body}</ClerkProvider> : body}</body></html>;
}
