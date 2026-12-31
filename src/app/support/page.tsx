import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Support · SAMURA AI" };

export default function SupportPage() {
  return (
    <main className="min-h-dvh bg-[#080b12] px-4 py-10 text-white sm:px-8">
      <article className="mx-auto max-w-3xl space-y-5 text-sm leading-7 text-slate-300">
        <h1 className="text-3xl font-semibold text-white">SAMURA AI Support</h1>
        <p>SAMURA currently serves a single operator and is not yet open to the public. For account, privacy, safety or access help, email <a href="mailto:bakande11@gmail.com" className="text-teal-200 hover:text-white">bakande11@gmail.com</a>.</p>
        <p>Describe what happened, the page you were on, and the time. Do not include passwords, tokens, private keys or sensitive personal data. Response is best effort.</p>
        <p>You can export account data as JSON, delete your account, disconnect connectors and revoke shared links from your workspace controls. For a privacy request you cannot complete there, email the address above.</p>
        <p><Link href="/privacy" className="text-teal-200 hover:text-white">Privacy Policy</Link>{" · "}<Link href="/terms" className="text-teal-200 hover:text-white">Terms of Service</Link>{" · "}<Link href="/contact" className="text-teal-200 hover:text-white">Contact</Link></p>
      </article>
    </main>
  );
}
