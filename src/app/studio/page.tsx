import Link from "next/link";
import { currentCapabilities } from "@/lib/ai/capability-status";
import { ArrowRight, BookOpen, Bot, Braces, Cable, Terminal, FileSpreadsheet, FileText, GitPullRequest, ImagePlus, ShieldCheck, Sparkles, FolderKanban } from "lucide-react";

const items = [
  { title: "Agent command center", eyebrow: "OBJECTIVE · PARALLEL TOOLS · VERIFIED", description: "Give SAMURA an objective. It plans, runs read tools in parallel across web, workspace, GitHub and Vercel, verifies against evidence, corrects once, and delivers with checkpoints. Writes stop for approval.", href: "/studio/agent", icon: Bot, action: "Open agent", ready: true },
  { title: "Code", eyebrow: "AVAILABLE NOW", description: "Switch to Code mode to generate, explain, review, and debug code with implementation-focused responses.", href: "/chat?mode=code", icon: Braces, action: "Open Code workspace", ready: true },
  { title: "GitHub engineering", eyebrow: "AI PATCH · HUMAN APPROVAL", description: "Inspect an authorized repository, generate a bounded AI patch, review and edit each file, then publish a new branch and draft pull request.", href: "/studio/github-engine", icon: GitPullRequest, action: "Open engineering workspace", ready: true },
  { title: "Documents & files", eyebrow: "ACCOUNT STORAGE · EXPORT", description: "Create, edit, save, reopen, and delete account-owned documents. Track word counts and export Markdown or plain text.", href: "/studio/documents", icon: FileText, action: "Open document workspace", ready: true },
  { title: "File analysis", eyebrow: "PDF · DOCX · XLSX · TEXT", description: "Ask questions about PDF, DOCX, XLSX, text, Markdown, CSV, JSON, logs, and source-code files. SAMURA cites source lines and does not store the uploaded file. Scanned PDFs cannot be read yet.", href: "/studio/file-analysis", icon: FileText, action: "Open file analysis", ready: true },
  { title: "Image creation", capabilityId: "image_generation", eyebrow: "IMAGE STUDIO", description: "Create original images from text prompts, choose canvas orientation, and download generated results.", href: "/studio/create", icon: ImagePlus, action: "Open image studio", ready: true },
  { title: "Connectors & plugins", eyebrow: "PLUGIN WORKSPACE AVAILABLE", description: "Explore the connector catalog, review permissions, and use the GitHub engineering workspace. Drive and Slack still require their own OAuth setup.", href: "/studio/connect", icon: Cable, action: "Open Connect marketplace", ready: true },
  { title: "Capability status", eyebrow: "LIVE CONFIGURATION", description: "See which capabilities are available, need configuration, or are still planned. Status is based on the current server-side registry.", href: "/studio/capabilities", icon: ShieldCheck, action: "View capability status", ready: true },
  { title: "Data analysis", eyebrow: "LOCAL CSV · PRIVATE", description: "Preview CSV data, calculate numeric summaries, and export results. Your file is processed in your browser and is not uploaded by this tool.", href: "/studio/data-analysis", icon: FileSpreadsheet, action: "Open data analysis workspace", ready: true },
  { title: "Web research", capabilityId: "web_search", eyebrow: "WEB RESEARCH", description: "Search public sources, generate source-linked reports, and display Gemini Search suggestions.", href: "/studio/research", icon: BookOpen, action: "Open research workspace", ready: true },
  { title: "Terminal", eyebrow: "SANDBOX · API EXPLORER", description: "Run JavaScript in an isolated browser sandbox with no network, explore SAMURA APIs read only, and jump to GitHub, Vercel, MCP and files. Writes and deploys stop for approval.", href: "/studio/terminal", icon: Terminal, action: "Open terminal", ready: true },
  { title: "Workspace", eyebrow: "PROJECTS · MEMORY · ASSISTANTS", description: "Organise work into projects, control what SAMURA remembers, create custom assistants, keep scheduled-task records, and export your data.", href: "/studio/workspace", icon: FolderKanban, action: "Open workspace", ready: true },
];

export const dynamic = "force-dynamic";

export default function StudioPage() {
  // Single source of truth: badges come from the same capability
  // registry as /studio/capabilities, never hardcoded setup labels.
  let capabilityStatus = new Map<string, string>();
  try { capabilityStatus = new Map(currentCapabilities().map((c) => [c.id, c.status])); } catch { /* honest fallback below */ }
  const eyebrowFor = (item: (typeof items)[number]) => {
    const id = "capabilityId" in item ? item.capabilityId : undefined;
    if (!id) return item.eyebrow;
    const status = capabilityStatus.get(id);
    if (status === "available") return "AVAILABLE NOW";
    if (status === "needs_configuration") return "SETUP REQUIRED";
    return "STATUS UNAVAILABLE";
  };
  return <main className="samura-studio-shell min-h-dvh px-4 py-8 text-white sm:px-8">
    <div className="mx-auto max-w-6xl">      <nav className="samura-studio-nav" aria-label="Workspace navigation"><Link href="/chat" className="samura-studio-brand"><span className="samura-studio-brand-mark"><Sparkles size={19}/></span><span>SAMURA <span className="text-teal-200">STUDIO</span></span></Link><Link href="/chat">Return to workspace <ArrowRight size={14}/></Link></nav>
      <Link href="/chat" className="inline-flex items-center gap-2 text-sm text-slate-400 transition hover:text-white"><ArrowRight size={16} className="rotate-180"/> Back to chat</Link>
      <header className="mb-10 mt-8 max-w-3xl">
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-teal-300/20 bg-teal-300/10 text-teal-200"><Sparkles size={21}/></div>
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-teal-200">SAMURA Studio</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-5xl">One workspace. More ways to create.</h1>
        <p className="mt-4 text-sm leading-7 text-slate-400">Build with code, create visual assets, draft documents, and connect the tools you trust. Each capability is explicit about what is active and what still needs configuration.</p>
      </header>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {items.map(item => { const Icon = item.icon; return <Link key={item.title} href={item.href} aria-label={item.action} className="flex min-h-[300px] flex-col rounded-3xl border border-white/10 bg-white/[0.035] p-6 transition hover:border-teal-200/40 hover:bg-white/[0.05] active:scale-[0.99]">
          <div className="mb-5 flex h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04] text-teal-200"><Icon size={21}/></div>
          <p className="text-[10px] font-bold tracking-[0.18em] text-teal-200">{eyebrowFor(item)}</p>
          <h2 className="mt-2 text-xl font-semibold">{item.title}</h2>
          <p className="mt-3 flex-1 text-sm leading-6 text-slate-400">{item.description}</p>
          <span className="mt-6 inline-flex items-center justify-between gap-3 rounded-xl border border-teal-200/25 bg-teal-200/[0.06] px-4 py-3 text-sm font-semibold text-teal-100">{item.action}<ArrowRight size={16}/></span>
        </Link>; })}
      </div>

    </div>
  </main>;
}
