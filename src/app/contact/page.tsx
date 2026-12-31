import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Contact · SAMURA AI" };

export default function ContactPage() {
  return (
    <main className="min-h-dvh bg-[#080b12] px-4 py-10 text-white sm:px-8">
      <article className="mx-auto max-w-3xl space-y-5 text-sm leading-7 text-slate-300">
        <h1 className="text-3xl font-semibold text-white">Contact SAMURA AI</h1>
        <p>SAMURA AI is built in memory of Samurat Akande, 1969 to 2024. It is operated by NSOS Technology, Olori-oko Ventures, Nigeria, and currently has a single operator. It is not yet open to the public and is not ready for real sensitive personal data.</p>
        <p>Contact: <a href="mailto:bakande11@gmail.com" className="text-teal-200 hover:text-white">bakande11@gmail.com</a>. Response is best effort. Never send passwords, tokens or private keys by email.</p>
        <p><Link href="/privacy" className="text-teal-200 hover:text-white">Privacy Policy</Link>{" · "}<Link href="/terms" className="text-teal-200 hover:text-white">Terms of Service</Link>{" · "}<Link href="/support" className="text-teal-200 hover:text-white">Support</Link></p>
      </article>
    </main>
  );
}
