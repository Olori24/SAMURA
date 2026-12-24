"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, Code2, FileJson, FileText, Github, LockKeyhole, Plug, Search, ShieldCheck, Slack, Sparkles, Triangle, type LucideIcon } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { captureProductEvent } from "@/lib/product-analytics";

type GitHubProfile = { login: string; name: string | null; avatarUrl: string; profileUrl: string };
type GitHubRepo = { id: number; fullName: string; url: string; description: string | null; language: string | null; stars: number; updatedAt: string };

type Connector = {
  id: string;
  name: string;
  category: "productivity" | "developer" | "utility";
  description: string;
  status: "available" | "setup_required";
  auth: "none" | "oauth" | "token";
  scopes: string[];
  actions: string[];
};

const iconFor: Record<string, LucideIcon> = {
  "text-tools": FileText,
  github: Github,
  vercel: Triangle,
  "google-drive": FileJson,
  slack: Slack,
  mcp: Plug,
};

export default function ConnectPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [connectors, setConnectors] = useState<Connector[]>([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<Connector | null>(null);
  const [input, setInput] = useState("");
  const [action, setAction] = useState("word_count");
  const [result, setResult] = useState("");
  const [running, setRunning] = useState(false);
  const [githubProfile, setGithubProfile] = useState<GitHubProfile | null>(null);
  const [githubConnected, setGithubConnected] = useState(false);
  const [githubRepos, setGithubRepos] = useState<GitHubRepo[]>([]);
  const [githubBusy, setGithubBusy] = useState(false);
  const [githubNotice, setGithubNotice] = useState("");
  const [inspectingRepo, setInspectingRepo] = useState("");
  const [inspection, setInspection] = useState<{ repository: { fullName: string; url: string; description: string | null; defaultBranch: string; language: string | null; stars: number; updatedAt: string }; files: Array<{ path: string; size: number | null; sha: string }>; readme: { path: string; content: string } | null; truncated: boolean } | null>(null);
  const [inspectionError, setInspectionError] = useState("");
  const [vercelConnected, setVercelConnected] = useState(false);
  const [vercelUsername, setVercelUsername] = useState<string | null>(null);
  const [vercelProjects, setVercelProjects] = useState<Array<{ id: string; name: string; framework: string | null }>>([]);
  const [vercelTeam, setVercelTeam] = useState<{ id: string; slug: string | null; name: string | null } | null>(null);
  const [vercelDeployments, setVercelDeployments] = useState<Array<{ id: string; name: string | null; url: string | null; state: string | null; target: string | null }>>([]);
  const [vercelSetup, setVercelSetup] = useState(false);
  const [vercelBusy, setVercelBusy] = useState(false);
  const [vercelNotice, setVercelNotice] = useState("");
  const [mcpUrl, setMcpUrl] = useState("");
  const [mcpToken, setMcpToken] = useState("");
  const [mcpTool, setMcpTool] = useState("");
  const [mcpArgs, setMcpArgs] = useState("{}");
  const [driveConnected, setDriveConnected] = useState(false);
  const [driveSetup, setDriveSetup] = useState(false);
  const [driveFiles, setDriveFiles] = useState<Array<{ id: string; name: string; webViewLink?: string }>>([]);
  const [driveNotice, setDriveNotice] = useState("");
  const [slackConnected, setSlackConnected] = useState(false);
  const [slackSetup, setSlackSetup] = useState(false);
  const [slackQuery, setSlackQuery] = useState("");
  const [slackMatches, setSlackMatches] = useState<Array<{ text: string; username: string | null; channel: string | null; permalink: string | null }>>([]);
  const [slackNotice, setSlackNotice] = useState("");

  useEffect(() => {
    if (isPending) return;
    if (!session?.user) { router.replace("/login"); return; }
    let active = true;
    fetch("/api/connectors", { cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not load connectors.");
        if (active) setConnectors(data.connectors);
      })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : "Could not load connectors."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isPending, session?.user, router]);

  useEffect(() => {
    if (isPending || !session?.user) return;
    let active = true;
    const result = new URLSearchParams(window.location.search).get("github");
    fetch("/api/connectors/github", { cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not check GitHub connection.");
        if (!active) return;
        if (result === "connected") setGithubNotice("GitHub connected successfully.");
        else if (result === "setup_required") setGithubNotice("GitHub OAuth is not configured in the production environment yet.");
        else if (result && result !== "connected") setGithubNotice("GitHub connection: " + result.replaceAll("_", " ") + ".");
        setGithubConnected(Boolean(data.connected));
        setGithubProfile(data.account ?? null);
        if (data.needsReauthorization) setGithubNotice("GitHub authorization expired. Reconnect to continue.");
      })
      .catch(e => { if (active) setGithubNotice(e instanceof Error ? e.message : "Could not check GitHub connection."); });
    return () => { active = false; };
  }, [isPending, session?.user]);

  async function loadGithubRepos() {
    setGithubBusy(true); setGithubNotice("");
    try {
      const response = await fetch("/api/connectors/github/repos", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load GitHub repositories.");
      setGithubRepos(data.repositories ?? []);
    } catch (e) {
      setGithubNotice(e instanceof Error ? e.message : "Could not load GitHub repositories.");
    } finally {
      setGithubBusy(false);
    }
  }

  async function inspectGithubRepo(fullName: string) {
    setInspectingRepo(fullName); setInspectionError(""); setInspection(null);
    try {
      const response = await fetch("/api/connectors/github/inspect?repository=" + encodeURIComponent(fullName), { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Repository inspection failed.");
      setInspection(data);
      captureProductEvent("github_repository_inspected", { file_count: data.files?.length ?? 0, listing_truncated: Boolean(data.truncated) });
    } catch (e) {
      setInspectionError(e instanceof Error ? e.message : "Repository inspection failed.");
    } finally {
      setInspectingRepo("");
    }
  }

  async function disconnectGithub() {
    setGithubBusy(true); setGithubNotice("");
    try {
      const response = await fetch("/api/connectors/github", { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not disconnect GitHub.");
      setGithubConnected(false); setGithubProfile(null); setGithubRepos([]);
      setGithubNotice("GitHub disconnected. The stored SAMURA credential was removed.");
    } catch (e) {
      setGithubNotice(e instanceof Error ? e.message : "Could not disconnect GitHub.");
    } finally {
      setGithubBusy(false);
    }
  }

  useEffect(() => {
    if (isPending || !session?.user) return;
    fetch("/api/connectors/vercel", { cache: "no-store" })
      .then(async r => { const d = await r.json(); if (r.ok) { setVercelConnected(Boolean(d.connected)); setVercelSetup(Boolean(d.setupRequired)); setVercelUsername(d.account?.username ?? null); setVercelProjects(d.projects ?? []); setVercelTeam(d.team ?? null); setVercelDeployments(d.deployments ?? []); if (d.needsReauthorization) setVercelNotice("Vercel authorization expired or the SAMURA installation was removed. Connect Vercel again to reconnect."); const v = new URLSearchParams(window.location.search).get("vercel"); if (v === "connected") setVercelNotice("Vercel connected successfully."); else if (v) setVercelNotice("Vercel connection: " + v.replaceAll("_", " ") + "."); } })
      .catch(() => {});
  }, [isPending, session?.user]);

  useEffect(() => {
    if (isPending || !session?.user) return;
    const params = new URLSearchParams(window.location.search);
    fetch("/api/connectors/google-drive", { cache: "no-store" }).then(async r => { const d = await r.json(); if (r.ok) { setDriveConnected(Boolean(d.connected)); setDriveSetup(Boolean(d.setupRequired)); setDriveFiles(d.files ?? []); if (d.needsReauthorization) setDriveNotice("Google Drive authorization expired. Reconnect to continue."); } }).catch(() => {});
    fetch("/api/connectors/slack", { cache: "no-store" }).then(async r => { const d = await r.json(); if (r.ok) { setSlackConnected(Boolean(d.connected)); setSlackSetup(Boolean(d.setupRequired)); } }).catch(() => {});
    const noticeTimer = setTimeout(() => {
      if (params.get("drive") === "connected") setDriveNotice("Google Drive connected successfully.");
      else if (params.get("drive")) setDriveNotice("Google Drive connection: " + (params.get("drive") ?? "").replaceAll("_", " ") + ".");
      if (params.get("slack") === "connected") setSlackNotice("Slack connected successfully.");
      else if (params.get("slack")) setSlackNotice("Slack connection: " + (params.get("slack") ?? "").replaceAll("_", " ") + ".");
    }, 0);
    return () => clearTimeout(noticeTimer);
  }, [isPending, session?.user]);

  async function disconnectOAuth(kind: "google-drive" | "slack") {
    const r = await fetch("/api/connectors/" + kind, { method: "DELETE" });
    if (!r.ok) { (kind === "slack" ? setSlackNotice : setDriveNotice)("Could not disconnect."); return; }
    if (kind === "slack") { setSlackConnected(false); setSlackMatches([]); setSlackNotice("Slack disconnected. Stored credential removed and revocation requested."); }
    else { setDriveConnected(false); setDriveFiles([]); setDriveNotice("Google Drive disconnected. Stored credential removed and revocation requested."); }
  }
  async function searchSlack(event: React.FormEvent) {
    event.preventDefault(); setSlackNotice("");
    const r = await fetch("/api/connectors/slack?q=" + encodeURIComponent(slackQuery), { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setSlackNotice(d.error ?? "Slack search failed."); return; }
    setSlackMatches(d.matches ?? []);
    if (!d.matches?.length) setSlackNotice("No Slack messages matched.");
  }

  async function disconnectVercel() {
    setVercelBusy(true);
    try {
      const r = await fetch("/api/connectors/vercel", { method: "DELETE" });
      if (!r.ok) throw new Error("Could not disconnect Vercel.");
      setVercelConnected(false); setVercelUsername(null); setVercelProjects([]); setVercelTeam(null); setVercelDeployments([]);
      setVercelNotice("Vercel disconnected and SAMURA\u2019s stored credential was removed. To fully invalidate the grant, also remove the SAMURA integration in your Vercel account or team settings.");
    } catch (e) { setVercelNotice(e instanceof Error ? e.message : "Could not disconnect Vercel."); }
    finally { setVercelBusy(false); }
  }

  async function runPlugin(event: React.FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setRunning(true); setError(""); setResult("");
    try {
      if (selected.id === "mcp") {
        const response = await fetch("/api/connectors/mcp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ serverUrl: mcpUrl, token: mcpToken || undefined, action, toolName: mcpTool || undefined, arguments: action === "call_tool" ? JSON.parse(mcpArgs || "{}") : undefined }) });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "MCP call failed.");
        setResult(JSON.stringify(data.result, null, 2));
        return;
      }
      const response = await fetch("/api/connectors/execute", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectorId: selected.id, action, text: input }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Plugin action failed.");
      setResult(JSON.stringify(data.result, null, 2));
      captureProductEvent("connector_action_completed", { connector_id: selected.id, connector_action: action });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Plugin action failed.");
    } finally {
      setRunning(false);
    }
  }

  const visible = connectors.filter(c => (c.name + " " + c.description + " " + c.category).toLowerCase().includes(query.toLowerCase()));

  if (isPending || loading) return <main className="samura-studio-shell grid min-h-dvh place-items-center bg-[#080b12] text-slate-400">Loading Connect…</main>;
  if (!session?.user) return null;

  return <main className="min-h-dvh bg-[#080b12] px-4 py-8 text-white sm:px-8">
    <div className="mx-auto max-w-6xl">
      <Link href="/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft size={16}/> Back to Studio</Link>
      <header className="mb-8 mt-8 max-w-3xl">
        <div className="mb-3 grid h-11 w-11 place-items-center rounded-2xl border border-teal-300/20 bg-teal-300/10 text-teal-200"><Plug size={21}/></div>
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-teal-200">SAMURA Connect</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-5xl">Your tools, under your control.</h1>
        <p className="mt-4 text-sm leading-7 text-slate-400">Explore plugins, inspect permissions, and run available actions. GitHub supports repository inspection and AI-generated, human-approved pull requests. Drive and Slack connect when their OAuth credentials are configured.</p>
        <div className="mt-4 flex flex-wrap gap-2"><Link href="/studio/github-engine" className="inline-flex items-center gap-2 rounded-xl border border-teal-200/25 bg-teal-200/[0.06] px-4 py-2.5 text-sm font-semibold text-teal-100 transition hover:bg-teal-200/10"><Github size={16}/> Open AI engineering workspace</Link><Link href="/studio/github-publish" className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/[0.04]">Manual single-file publisher</Link></div>
      </header>

      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative w-full sm:max-w-md"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500"/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search connectors and plugins" className="w-full rounded-xl border border-white/10 bg-white/[0.035] py-3 pl-9 pr-3 text-sm outline-none focus:border-teal-200/40"/></div>
        <p className="text-xs text-slate-500">{connectors.filter(c=>c.status==="available").length} available · {connectors.filter(c=>c.status==="setup_required").length} require setup</p>
      </div>

      {error && <p role="alert" className="mb-4 rounded-xl border border-amber-200/20 bg-amber-200/5 p-3 text-sm text-amber-100">{error}</p>}

      {visible.length === 0 && <p role="status" className="mb-4 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-400">No connectors match “{query}”. Try GitHub, Vercel or text tools.</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {visible.map(connector => {
          const Icon = iconFor[connector.id] ?? Plug;
          const available = connector.status === "available";
          const connected = connector.id === "github" ? githubConnected
            : connector.id === "vercel" ? vercelConnected
            : connector.id === "google-drive" ? driveConnected
            : connector.id === "slack" ? slackConnected : false;
          return <article key={connector.id} className="rounded-3xl border border-white/10 bg-white/[0.035] p-5 sm:p-6">
            <div className="flex items-start gap-4">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-white/10 bg-white/[0.04] text-teal-200"><Icon size={22}/></div>
              <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{connector.name}</h2><span className={"rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wider " + (available ? "bg-teal-200/10 text-teal-200" : "bg-white/5 text-slate-400")}>{connected ? "Connected" : available ? "Available" : "Setup required"}</span></div><p className="mt-2 text-sm leading-6 text-slate-400">{connector.description}</p></div>
            </div>
            <div className="mt-5 border-t border-white/10 pt-4"><p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-300"><ShieldCheck size={14}/> Permissions / data access</p><ul className="space-y-1">{connector.scopes.map(scope=><li key={scope} className="text-xs leading-5 text-slate-500">• {scope}</li>)}</ul></div>
            <div className="mt-4 flex flex-wrap gap-2">{connector.actions.map(a=><span key={a} className="rounded-lg border border-white/10 px-2 py-1 text-[11px] text-slate-400">{a.replaceAll("_"," ")}</span>)}</div>
            <button onClick={()=>{if(connected){document.getElementById(connector.id==="vercel"?"vercel-heading":connector.id==="google-drive"?"drive-heading":connector.id==="slack"?"slack-heading":"")?.scrollIntoView({behavior:"smooth"});if(connector.id==="github")window.scrollBy({top:600,behavior:"smooth"});return;}if(available&&(connector.id==="github"||connector.id==="google-drive"||connector.id==="slack")){window.location.assign("/api/connectors/"+connector.id+"/authorize");return;}setSelected(connector);setResult("");setError("");setAction(connector.actions[0] ?? "");setInput("");}} className="mt-5 inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-sm font-medium transition hover:border-teal-200/30 hover:bg-white/[0.035]">{connected ? <><CheckCircle2 size={15}/> Connected, manage below</> : available&&(connector.id==="github"||connector.id==="google-drive"||connector.id==="slack") ? <><Plug size={15}/> Connect {connector.name}</> : available ? <><Sparkles size={15}/> Open plugin</> : <><LockKeyhole size={15}/> View setup requirements</>}</button>
          </article>;
        })}
      </div>

      <section className="mt-6 rounded-3xl border border-teal-200/15 bg-teal-200/[0.035] p-5 sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-teal-200"><Github size={21}/></div>
            <div>
              <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">GitHub account</h2><span className={"rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wider " + (githubConnected ? "bg-teal-200/10 text-teal-200" : "bg-white/5 text-slate-400")}>{githubConnected ? "Connected" : "Not connected"}</span></div>
              <p className="mt-1 text-sm leading-6 text-slate-400">Connect using GitHub OAuth with repository access. SAMURA encrypts the token at rest, displays repositories the account can access, and checks effective write permission before publishing. AI-generated changes require your approval and are published to a new branch and draft pull request.</p>
              {githubProfile && <a href={githubProfile.profileUrl} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-2 text-sm text-teal-200 hover:text-white">{githubProfile.name || githubProfile.login} · @{githubProfile.login}</a>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {!githubConnected ? <a href="/api/connectors/github/authorize" className="inline-flex items-center gap-2 rounded-xl bg-teal-200 px-4 py-2.5 text-sm font-bold text-[#07120e]"><Github size={15}/> Connect GitHub</a> : <>
              <button disabled={githubBusy} onClick={()=>void loadGithubRepos()} className="rounded-xl bg-teal-200 px-4 py-2.5 text-sm font-bold text-[#07120e] disabled:opacity-50">{githubBusy ? "Loading…" : "Load authorized repositories"}</button>
              <button disabled={githubBusy} onClick={()=>void disconnectGithub()} className="rounded-xl border border-white/15 px-4 py-2.5 text-sm text-slate-300 disabled:opacity-50">Disconnect</button>
            </>}
          </div>
        </div>
        {githubNotice && <p role="status" className="mt-4 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-slate-300">{githubNotice}</p>}
        {githubRepos.length > 0 && <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {githubRepos.map(repo => <article key={repo.id} className="rounded-2xl border border-white/10 bg-black/20 p-4">
            <a href={repo.url} target="_blank" rel="noreferrer" className="font-medium text-teal-200 hover:text-white">{repo.fullName}</a>
            <p className="mt-2 text-sm leading-5 text-slate-400">{repo.description || "No description provided."}</p>
            <p className="mt-3 text-xs text-slate-500">{repo.language || "Language not specified"} · {repo.stars} stars</p>
            <button disabled={Boolean(inspectingRepo)} onClick={() => void inspectGithubRepo(repo.fullName)} className="mt-4 rounded-xl border border-teal-200/20 px-3 py-2 text-sm font-medium text-teal-100 disabled:opacity-50">{inspectingRepo === repo.fullName ? "Inspecting…" : "Inspect repository"}</button>
          </article>)}
        </div>}
        {inspectionError && <p role="alert" className="mt-4 rounded-xl border border-amber-200/20 bg-amber-200/5 p-3 text-sm text-amber-100">{inspectionError}</p>}
        {inspection && <section className="mt-5 rounded-2xl border border-teal-200/20 bg-black/20 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-xs font-bold uppercase tracking-wider text-teal-200">Read-only repository inspection</p><h3 className="mt-1 font-semibold">{inspection.repository.fullName}</h3><p className="mt-1 text-xs text-slate-400">Default branch: {inspection.repository.defaultBranch} · {inspection.files.length} files indexed{inspection.truncated ? " (limited listing)" : ""}</p></div>
            <a href={inspection.repository.url} target="_blank" rel="noreferrer" className="text-sm text-teal-200 hover:text-white">Open on GitHub ↗</a>
          </div>
          {inspection.readme && <div className="mt-4"><h4 className="text-sm font-semibold">README · {inspection.readme.path}</h4><pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-white/10 bg-black/20 p-3 text-xs leading-5 text-slate-300">{inspection.readme.content}</pre></div>}
          <h4 className="mt-4 text-sm font-semibold">Repository files</h4>
          <div className="mt-2 max-h-72 overflow-auto rounded-xl border border-white/10">{inspection.files.map(file => <div key={file.path} className="flex items-center justify-between gap-3 border-b border-white/5 px-3 py-2 last:border-b-0"><span className="min-w-0 break-all font-mono text-xs text-slate-300">{file.path}</span><span className="shrink-0 text-[10px] text-slate-500">{file.size === null ? "size n/a" : file.size + " B"}</span></div>)}</div>
          <p className="mt-3 text-xs leading-5 text-slate-500">This first inspection stage is read-only. It does not write files, create branches, or open pull requests.</p>
        </section>}
      </section>

      {selected && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="plugin-title">
        <section className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-white/10 bg-[#0c111b] p-5 shadow-2xl sm:p-7">
          <div className="flex items-start justify-between gap-4"><div><p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-200">SAMURA Connect</p><h2 id="plugin-title" className="mt-2 text-xl font-semibold">{selected.name}</h2></div><button onClick={()=>setSelected(null)} className="rounded-lg border border-white/10 px-3 py-1.5 text-sm text-slate-300">Close</button></div>
          {selected.status === "available" && (selected.id === "text-tools" || selected.id === "mcp") ? <form onSubmit={runPlugin} className="mt-5 space-y-4">
            <label className="block text-sm text-slate-300">Action<select value={action} onChange={e=>setAction(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-[#111722] px-3 py-3 text-sm text-white">{selected.actions.map(a=><option key={a} value={a}>{a.replaceAll("_"," ")}</option>)}</select></label>
            {selected.id === "mcp" ? <>
              <label className="block text-sm text-slate-300">MCP server URL<input value={mcpUrl} onChange={e=>setMcpUrl(e.target.value)} required placeholder="https://example.com/mcp" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white outline-none focus:border-teal-200/40"/></label>
              <label className="block text-sm text-slate-300">Bearer token (optional, never stored)<input type="password" autoComplete="off" value={mcpToken} onChange={e=>setMcpToken(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white outline-none focus:border-teal-200/40"/></label>
              {action === "call_tool" && <><label className="block text-sm text-slate-300">Tool name<input value={mcpTool} onChange={e=>setMcpTool(e.target.value)} required className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white outline-none focus:border-teal-200/40"/></label>
              <label className="block text-sm text-slate-300">Arguments (JSON)<textarea value={mcpArgs} onChange={e=>setMcpArgs(e.target.value)} rows={4} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm text-white outline-none focus:border-teal-200/40"/></label></>}
            </> : <label className="block text-sm text-slate-300">Input<textarea value={input} onChange={e=>setInput(e.target.value)} required maxLength={20000} rows={6} placeholder={action==="format_json" ? '{"name":"SAMURA","plugins":["text tools"]}' : "Paste text to analyze…"} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm leading-6 text-white outline-none focus:border-teal-200/40"/></label>}
            <p className="text-xs text-slate-400">{selected.id === "mcp" ? (!mcpUrl.trim() ? "Enter the MCP server URL first." : "Ready to run.") : (!input.trim() ? "Paste your input first, then tap Run." : "Ready to run.")}</p><button disabled={running || (selected.id === "mcp" ? !mcpUrl.trim() : !input.trim())} className="inline-flex items-center gap-2 rounded-xl bg-teal-200 px-4 py-3 text-sm font-bold text-[#07120e] disabled:opacity-40">{running ? "Running…" : <><Code2 size={15}/> Run plugin action</>}</button>
          </form> : selected.id === "vercel" && selected.status === "available" ? <div className="mt-5 rounded-2xl border border-teal-200/15 bg-teal-200/[0.04] p-4"><p className="text-sm font-semibold text-teal-100">Vercel connector is available</p><p className="mt-2 text-sm leading-6 text-slate-400">Close this and use the Vercel account section below: install SAMURA on your Vercel account or team with read-only project, deployment and team access. No token to paste, and SAMURA cannot deploy or change anything.</p><button onClick={()=>{setSelected(null); document.getElementById("vercel-heading")?.scrollIntoView({behavior:"smooth"});}} className="mt-4 rounded-xl bg-teal-200 px-4 py-2.5 text-sm font-bold text-[#07120e]">Go to Vercel connect</button></div> : selected.id === "github" ? <div className="mt-5 rounded-2xl border border-amber-200/15 bg-amber-200/[0.04] p-4"><p className="flex items-center gap-2 text-sm font-semibold text-amber-100"><LockKeyhole size={16}/> GitHub OAuth configuration not detected</p><p className="mt-2 text-sm leading-6 text-slate-400">The GitHub connection flow is implemented, including OAuth authorization, state validation, encrypted token storage, public repository listing, and disconnect handling. This environment is not reporting all required OAuth settings as configured. Verify GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET, and SAMURA_CONNECTOR_ENCRYPTION_KEY in Vercel Production, then redeploy. Do not paste secrets into this page.</p><p className="mt-3 text-xs text-slate-500">Requested access: {selected.scopes.join(", ")}</p></div> : <div className="mt-5 rounded-2xl border border-amber-200/15 bg-amber-200/[0.04] p-4"><p className="flex items-center gap-2 text-sm font-semibold text-amber-100"><LockKeyhole size={16}/> External OAuth setup required</p><p className="mt-2 text-sm leading-6 text-slate-400">This integration is listed for planning only. It is not connected, and no external action can run yet. Before enabling it, SAMURA needs registered OAuth credentials, redirect URI configuration, encrypted token storage, scope consent, and revocation handling.</p><p className="mt-3 text-xs text-slate-500">Requested access: {selected.scopes.join(", ")}</p></div>}
          {error && <p role="alert" className="mt-4 rounded-xl border border-amber-200/20 bg-amber-200/5 p-3 text-sm text-amber-100">{error}</p>}
          {result && <div className="mt-4 rounded-2xl border border-teal-200/15 bg-teal-200/[0.04] p-4"><p className="mb-2 flex items-center gap-2 text-sm font-semibold text-teal-100"><CheckCircle2 size={16}/> Action completed</p><pre className="overflow-x-auto whitespace-pre-wrap break-words text-xs leading-5 text-slate-300">{result}</pre></div>}
        </section>
      </div>}

      <section aria-labelledby="vercel-heading" className="mt-6 rounded-3xl border border-white/15 bg-white/[0.03] p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2"><h2 id="vercel-heading" className="font-semibold">Vercel account</h2><span className={"rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wider " + (vercelConnected ? "bg-teal-200/10 text-teal-200" : "bg-white/5 text-slate-400")}>{vercelConnected ? "Connected" : "Not connected"}</span></div>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Install SAMURA on your Vercel account or team and choose which projects it can see. Access is read-only (projects, deployments, team), there is no token to create or paste, and SAMURA stores the grant encrypted. Vercel shows a completion page after you approve; then return here.</p>
        {vercelConnected ? <div className="mt-4">
          {vercelUsername && <p className="text-sm text-teal-200">Connected as {vercelUsername}{vercelTeam ? " on team " + (vercelTeam.name || vercelTeam.slug || vercelTeam.id) : ""}</p>}
          {vercelProjects.length > 0 ? <div className="mt-4 grid gap-3 sm:grid-cols-2">{vercelProjects.map(pr => <article key={pr.id} className="rounded-2xl border border-white/10 bg-black/20 p-4"><p className="font-medium">{pr.name}</p><p className="mt-1 text-xs text-slate-500">{pr.framework || "Framework not specified"}</p></article>)}</div> : <p className="mt-3 text-sm text-slate-500">No projects found on this Vercel account yet.</p>}
          {vercelDeployments.length > 0 && <div className="mt-5"><h3 className="text-sm font-semibold text-slate-200">Recent deployments</h3><ul className="mt-2 space-y-2">{vercelDeployments.map(d => <li key={d.id} className="flex flex-wrap gap-x-3 text-sm text-slate-400"><span className="text-slate-200">{d.name || d.id}</span><span>{d.state || "unknown state"}</span>{d.target && <span>{d.target}</span>}{d.url && <a href={"https://" + d.url} target="_blank" rel="noreferrer" className="text-teal-200 hover:text-white">{d.url}</a>}</li>)}</ul></div>}
          <button disabled={vercelBusy} onClick={() => void disconnectVercel()} className="mt-4 rounded-xl border border-white/15 px-4 py-2.5 text-sm text-slate-300 disabled:opacity-50">Disconnect Vercel</button>
        </div> : vercelSetup ? <p className="mt-4 text-sm text-slate-500">Waiting on the SAMURA Vercel integration registration (VERCEL_INTEGRATION_CLIENT_ID, VERCEL_INTEGRATION_CLIENT_SECRET and VERCEL_INTEGRATION_SLUG) in the production environment. Once set, this becomes a Connect Vercel button.</p> : <a href="/api/connectors/vercel/authorize" className="mt-4 inline-flex min-h-[48px] items-center rounded-xl bg-teal-200 px-5 py-3 text-sm font-bold text-[#07120e]">Connect Vercel</a>}
        {vercelNotice && <p role="status" className="mt-4 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-slate-300">{vercelNotice}</p>}
      </section>

      <section aria-labelledby="drive-heading" className="mt-6 rounded-3xl border border-white/15 bg-white/[0.03] p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2"><h2 id="drive-heading" className="font-semibold">Google Drive account</h2><span className={"rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wider " + (driveConnected ? "bg-teal-200/10 text-teal-200" : "bg-white/5 text-slate-400")}>{driveConnected ? "Connected" : driveSetup ? "Setup required" : "Not connected"}</span></div>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Uses the non-sensitive drive.file scope: SAMURA only sees files it creates or you open with it, never your whole Drive.</p>
        {driveConnected ? <div className="mt-4">{driveFiles.length > 0 ? <ul className="space-y-2">{driveFiles.map(f => <li key={f.id} className="text-sm">{f.webViewLink ? <a href={f.webViewLink} target="_blank" rel="noreferrer" className="text-teal-200 hover:text-white">{f.name}</a> : f.name}</li>)}</ul> : <p className="text-sm text-slate-500">No SAMURA-accessible Drive files yet.</p>}<button onClick={() => void disconnectOAuth("google-drive")} className="mt-4 rounded-xl border border-white/15 px-4 py-2.5 text-sm text-slate-300">Disconnect Drive</button></div>
        : driveSetup ? <p className="mt-3 text-sm text-slate-500">Waiting on Google OAuth credentials in the production environment.</p>
        : <a href="/api/connectors/google-drive/authorize" className="mt-4 inline-flex min-h-[48px] items-center rounded-xl bg-teal-200 px-5 py-3 text-sm font-bold text-[#07120e]">Connect Google Drive</a>}
        {driveNotice && <p role="status" className="mt-4 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-slate-300">{driveNotice}</p>}
      </section>

      <section aria-labelledby="slack-heading" className="mt-6 rounded-3xl border border-white/15 bg-white/[0.03] p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-2"><h2 id="slack-heading" className="font-semibold">Slack account</h2><span className={"rounded-full px-2 py-1 text-[10px] font-bold uppercase tracking-wider " + (slackConnected ? "bg-teal-200/10 text-teal-200" : "bg-white/5 text-slate-400")}>{slackConnected ? "Connected" : slackSetup ? "Setup required" : "Not connected"}</span></div>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-400">Search messages you can already see, with your own Slack user token. SAMURA never posts as you.</p>
        {slackConnected ? <div className="mt-4"><form onSubmit={searchSlack} className="flex flex-col gap-3 sm:flex-row"><label className="sr-only" htmlFor="slack-query">Search Slack messages</label><input id="slack-query" value={slackQuery} onChange={e => setSlackQuery(e.target.value)} placeholder="Search Slack messages" className="min-h-[48px] flex-1 rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-sm outline-none focus:border-teal-200/40"/><button disabled={!slackQuery.trim()} className="min-h-[48px] rounded-xl bg-teal-200 px-5 py-3 text-sm font-bold text-[#07120e] disabled:opacity-40">Search</button></form>
        {slackMatches.length > 0 && <ul className="mt-4 space-y-3">{slackMatches.map((m, i) => <li key={i} className="rounded-2xl border border-white/10 bg-black/20 p-4 text-sm"><p className="text-xs text-slate-500">#{m.channel ?? "channel"} · {m.username ?? "user"}</p><p className="mt-1 leading-6 text-slate-300">{m.text}</p>{m.permalink && <a href={m.permalink} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-teal-200">Open in Slack</a>}</li>)}</ul>}
        <button onClick={() => void disconnectOAuth("slack")} className="mt-4 rounded-xl border border-white/15 px-4 py-2.5 text-sm text-slate-300">Disconnect Slack</button></div>
        : slackSetup ? <p className="mt-3 text-sm text-slate-500">Waiting on Slack OAuth credentials in the production environment.</p>
        : <a href="/api/connectors/slack/authorize" className="mt-4 inline-flex min-h-[48px] items-center rounded-xl bg-teal-200 px-5 py-3 text-sm font-bold text-[#07120e]">Connect Slack</a>}
        {slackNotice && <p role="status" className="mt-4 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5 text-sm text-slate-300">{slackNotice}</p>}
      </section>

      <section className="mt-8 rounded-3xl border border-white/10 bg-white/[0.025] p-5 sm:p-7"><div className="flex items-start gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal-200/10 text-teal-200"><ShieldCheck size={19}/></div><div><h2 className="font-semibold">Permission-first by design</h2><p className="mt-2 text-sm leading-6 text-slate-400">Plugin actions are allowlisted on the server, input is schema-validated, and requests require an authenticated SAMURA session. External connectors activate only when their OAuth credentials are configured; tokens are encrypted at rest and disconnect revokes where the provider supports it.</p></div></div></section>
    </div>
  </main>;
}
