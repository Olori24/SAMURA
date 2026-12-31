import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Terms of Service · SAMURA AI" };

// Public terms page required for Google OAuth consent publishing.
// Full final-ready text lives in docs/legal/TERMS_OF_SERVICE.md pending
// Nigerian legal review.
export default function TermsPage() {
  return (
    <main className="min-h-dvh bg-[#080b12] px-4 py-10 text-white sm:px-8">
      <article className="mx-auto max-w-3xl space-y-5 text-sm leading-7 text-slate-300">
        <h1 className="text-3xl font-semibold text-white">SAMURA AI Terms of Service</h1>
        <p>SAMURA AI is operated by NSOS Technology (Olori-oko Ventures, Nigeria). Contact: <a href="mailto:bakande11@gmail.com" className="text-teal-200 hover:text-white">bakande11@gmail.com</a>.</p>
        <h2 className="text-lg font-semibold text-white">The service</h2>
        <p>SAMURA is an AI workspace: chat, projects, memory, documents, assistants, web research with citations, image generation, file analysis, optional connectors, and scheduled tasks that run automatically as you configure them. SAMURA currently has a single operator user and is not yet open to the public.</p>
        <h2 className="text-lg font-semibold text-white">AI output</h2>
        <p>AI output can be wrong. Verify important facts, figures and citations before relying on them. SAMURA does not provide legal, medical, financial or other regulated professional advice. Agent write actions and GitHub publishing always require your explicit approval of the exact action.</p>
        <h2 className="text-lg font-semibold text-white">Your responsibilities</h2>
        <p>Keep your account secure, only connect accounts and data you are authorised to use, and do not use SAMURA for unlawful, harmful or deceptive activity, or to infringe others&apos; rights. You are responsible for content you submit and for reviewing scheduled-task results before acting on them.</p>
        <h2 className="text-lg font-semibold text-white">Availability and liability</h2>
        <p>The service is provided as available, without warranty. Features that depend on external providers may be interrupted by those providers. Nothing in these terms limits liability that cannot be limited under Nigerian law.</p>
        <h2 className="text-lg font-semibold text-white">Status</h2>
        <p>The full terms text is final-ready and awaiting Nigerian legal review before public launch.</p>
        <p><Link href="/privacy" className="text-teal-200 hover:text-white">Privacy Policy</Link>{" · "}<Link href="/contact" className="text-teal-200 hover:text-white">Contact</Link>{" · "}<Link href="/support" className="text-teal-200 hover:text-white">Support</Link></p>
      </article>
    </main>
  );
}
