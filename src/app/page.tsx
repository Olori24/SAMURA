import Link from "next/link";
import { CurrencyNote } from "@/components/currency-note";
import {
  ArrowRight,
  AudioWaveform,
  BookOpen,
  Braces,
  Cable,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  GitPullRequest,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const pains = [
  {
    number: "01",
    pain: "Your work is scattered across chats, files and tools.",
    answer:
      "SAMURA keeps conversations, projects, memory and documents in one account workspace, so the next step starts from context, not from zero.",
  },
  {
    number: "02",
    pain: "AI answers fast, then forgets why it mattered.",
    answer:
      "User controlled memory and project organisation help SAMURA carry the useful parts forward. You decide what is saved, and you can export your data.",
  },
  {
    number: "03",
    pain: "You cannot tell what is real, ready or still setup.",
    answer:
      "Capability status is explicit. Available, needs configuration and planned are labelled plainly, so trust is earned by proof, not by claims.",
  },
  {
    number: "04",
    pain: "Powerful tools feel risky when they act without you.",
    answer:
      "Connector and GitHub engineering flows are permissioned and bounded. Patches are reviewed by a human before anything is published.",
  },
];

const capabilities = [
  {
    title: "Chat and Code",
    label: "Available now",
    description:
      "Think, plan, explain, review and debug in persistent conversations, with a code focused mode when the work turns technical.",
    href: "/chat",
    action: "Start a conversation",
    icon: Braces,
  },
  {
    title: "GitHub engineering",
    label: "Human approval",
    description:
      "Inspect an authorised repository, generate a bounded patch, review every file, then publish a branch and draft pull request.",
    href: "/studio/github-engine",
    action: "Open engineering",
    icon: GitPullRequest,
  },
  {
    title: "Documents and files",
    label: "Account storage",
    description:
      "Create, edit, save and export documents. Ask cited questions about text, Markdown, CSV, JSON, logs and source files.",
    href: "/studio/documents",
    action: "Open documents",
    icon: FileText,
  },
  {
    title: "Data analysis",
    label: "Local CSV",
    description:
      "Preview CSV data, calculate numeric summaries and export results. The file is processed in your browser by this tool.",
    href: "/studio/data-analysis",
    action: "Analyse data",
    icon: FileSpreadsheet,
  },
  {
    title: "Web research",
    label: "Setup required",
    description:
      "Source linked research reports when an administrator configured search path is available. Status is shown before you rely on it.",
    href: "/studio/research",
    action: "See research",
    icon: BookOpen,
  },
  {
    title: "Workspace",
    label: "Projects and memory",
    description:
      "Organise projects, control memory, create custom assistants, keep scheduled task records and export account data.",
    href: "/studio/workspace",
    action: "Open workspace",
    icon: FolderKanban,
  },
];

export default function Home() {
  return (
    <main className="samura-landing">
      <a className="samura-skip" href="#main-content">
        Skip to content
      </a>
      <header className="samura-landing-nav">
        <Link href="/" className="samura-landing-brand" aria-label="SAMURA AI home">
          <span className="samura-landing-mark">
            <AudioWaveform size={20} aria-hidden="true" />
          </span>
          <span>SAMURA</span>
        </Link>
        <nav aria-label="Primary">
          <Link href="/studio">Studio</Link>
          <Link href="/studio/capabilities">Capability status</Link>
          <Link href="/login">Sign in</Link>
          <Link href="/chat" className="samura-landing-nav-cta">
            Start chat <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </nav>
      </header>

      <div id="main-content">
        <section className="samura-hero" aria-labelledby="samura-hero-title">
          <div className="samura-hero-copy">
            <p className="samura-eyebrow">
              <Sparkles size={15} aria-hidden="true" /> Central Bank of Virtues edition
            </p>
            <h1 id="samura-hero-title">
              Intelligence that remembers <em>the work</em>, not just the chat.
            </h1>
            <p className="samura-hero-lede">
              SAMURA brings chat, code, documents, research and permissioned
              tools into one calm workspace. Unity and progress in the work.
              Virtue and strength in the standard. Honest about what still
              needs setup.
            </p>
            <div className="samura-hero-actions">
              <Link href="/chat" className="samura-primary-cta">
                Start chat <ArrowRight size={17} aria-hidden="true" />
              </Link>
              <Link href="/studio" className="samura-secondary-cta">
                Explore Studio
              </Link>
            </div>
            <p className="samura-hero-note">
              Your conversations are private to your account. SAMURA can make
              mistakes, so verify important information.
            </p>
          </div>

          <CurrencyNote priority />
        </section>

        <div className="samura-virtues-ribbon" aria-label="SAMURA virtues">
          <span>Unity and Progress</span>
          <i aria-hidden="true" />
          <span>Virtue</span>
          <i aria-hidden="true" />
          <span>Strength</span>
          <i aria-hidden="true" />
          <span>Honest work</span>
        </div>

        <section className="samura-brief-wrap" aria-label="Workspace brief">
          <aside className="samura-brief" aria-label="Illustrative SAMURA workspace brief">
            <div className="samura-brief-head">
              <span>Workspace brief</span>
              <span className="samura-brief-tag">Illustrative</span>
            </div>
            <p className="samura-brief-title">Good morning. Here is the work, in order.</p>
            <ul>
              <li>
                <span className="samura-brief-dot" aria-hidden="true" />
                <span>
                  <strong>Plan</strong>
                  <small>Turn the idea into the next practical step.</small>
                </span>
                <span className="samura-brief-state">Ready</span>
              </li>
              <li>
                <span className="samura-brief-dot" aria-hidden="true" />
                <span>
                  <strong>Code review</strong>
                  <small>Bounded patch, waiting for your approval.</small>
                </span>
                <span className="samura-brief-state">Review</span>
              </li>
              <li>
                <span className="samura-brief-dot" aria-hidden="true" />
                <span>
                  <strong>Document</strong>
                  <small>Draft saved to your account, ready to export.</small>
                </span>
                <span className="samura-brief-state">Saved</span>
              </li>
              <li>
                <span className="samura-brief-dot" aria-hidden="true" />
                <span>
                  <strong>Research</strong>
                  <small>Sources linked, limits stated plainly.</small>
                </span>
                <span className="samura-brief-state">Cited</span>
              </li>
            </ul>
            <Link href="/studio/capabilities" className="samura-brief-link">
              Check live capability status <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </aside>
        </section>

        <section className="samura-pains" aria-labelledby="samura-pains-title">
          <p className="samura-eyebrow">The everyday pain</p>
          <h2 id="samura-pains-title">Less scatter. More finished work.</h2>
          <div className="samura-pain-list">
            {pains.map((item) => (
              <article key={item.number}>
                <span className="samura-pain-number" aria-hidden="true">
                  {item.number}
                </span>
                <h3>{item.pain}</h3>
                <p>{item.answer}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="samura-capabilities" aria-labelledby="samura-capabilities-title">
          <p className="samura-eyebrow">Studio</p>
          <h2 id="samura-capabilities-title">One workspace. More ways to create.</h2>
          <p className="samura-section-lede">
            Every capability says what it does and what it needs. No black box
            promises, no invented results.
          </p>
          <div className="samura-capability-grid">
            {capabilities.map((item) => {
              const Icon = item.icon;
              return (
                <article key={item.title}>
                  <div className="samura-capability-icon">
                    <Icon size={21} aria-hidden="true" />
                  </div>
                  <p className="samura-capability-label">{item.label}</p>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                  <Link href={item.href}>
                    {item.action} <ArrowRight size={15} aria-hidden="true" />
                  </Link>
                </article>
              );
            })}
          </div>
        </section>

        <section className="samura-trust" aria-labelledby="samura-trust-title">
          <div>
            <p className="samura-eyebrow">
              <ShieldCheck size={15} aria-hidden="true" /> Trust by design
            </p>
            <h2 id="samura-trust-title">Powerful, with your hand on the gate.</h2>
            <p>
              Authentication and authorisation are enforced on the server.
              User owned records are protected by application checks and
              database safeguards. Connectors stay permissioned, and human
              approval stands before publishing.
            </p>
          </div>
          <ul>
            <li>
              <Cable size={18} aria-hidden="true" />
              <span>
                <strong>Permissioned connectors</strong>
                <small>GitHub and Vercel under your control. Other connectors state their setup needs.</small>
              </span>
            </li>
            <li>
              <ShieldCheck size={18} aria-hidden="true" />
              <span>
                <strong>Honest limits</strong>
                <small>Provider setup, cost and capability status are shown, not hidden.</small>
              </span>
            </li>
            <li>
              <FolderKanban size={18} aria-hidden="true" />
              <span>
                <strong>Your data, your control</strong>
                <small>Memory controls, account export and clear privacy and terms pages.</small>
              </span>
            </li>
          </ul>
        </section>

        <section className="samura-memorial-band" aria-labelledby="samura-memorial-band-title">
          <div className="samura-candle samura-candle-small" aria-hidden="true">
            <span className="samura-candle-flame" />
            <span className="samura-candle-body" />
            <span className="samura-candle-glow" />
          </div>
          <p className="samura-eyebrow samura-memorial-eyebrow">In loving memory</p>
          <h2 id="samura-memorial-band-title">For Samurat Akande, 1969 to 2024, my mother, whose light is still on in this house.</h2>
          <p>
            She is not here to see SAMURA take shape. So a quiet room stays
            inside the work, kept with gratitude, where the builder comes
            back to remember why he started.
          </p>
          <Link href="/memorial" className="samura-memorial-band-link">
            Enter the memorial <ArrowRight size={15} aria-hidden="true" />
          </Link>
        </section>

        <section className="samura-final" aria-labelledby="samura-final-title">
          <p className="samura-eyebrow">Begin</p>
          <h2 id="samura-final-title">Bring the work. SAMURA will help you finish it.</h2>
          <div className="samura-hero-actions">
            <Link href="/chat" className="samura-primary-cta">
              Start chat <ArrowRight size={17} aria-hidden="true" />
            </Link>
            <Link href="/login" className="samura-secondary-cta">
              Sign in
            </Link>
          </div>
        </section>
      </div>

      <footer className="samura-landing-footer">
        <span>SAMURA AI. Built with purpose, measured by proof.</span>
        <nav aria-label="Footer">
          <Link href="/studio">Studio</Link>
          <Link href="/studio/capabilities">Capability status</Link>
          <Link href="/memorial">Memorial</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
        </nav>
      </footer>

      <div className="samura-landing-sticky">
        <Link href="/chat" className="samura-primary-cta">
          Start chat <ArrowRight size={16} aria-hidden="true" />
        </Link>
      </div>
    </main>
  );
}
