"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Brain, Bot, CalendarClock, CheckCircle2, Download, FolderKanban, Sparkles, Trash2 } from "lucide-react";
import { WorkspaceSkeleton } from "@/components/samura-loading";
import { authClient } from "@/lib/auth-client";
type Row = { id: string; name?: string; title?: string; content?: string; description?: string; intervalMinutes?: number; nextRunAt?: string; enabled?: boolean };
const sections = [
  { key: "projects", title: "Projects", icon: FolderKanban, endpoint: "/api/projects", field: "name", placeholder: "Project name", note: "Group conversations under a project with its own instructions." },
  { key: "assistants", title: "Custom assistants", icon: Bot, endpoint: "/api/assistants", field: "name", placeholder: "Assistant name", note: "Reusable assistants with their own instructions." },
  { key: "memories", title: "Memory", icon: Brain, endpoint: "/api/memories", field: "content", placeholder: "Something SAMURA should remember", note: "You control every memory. Delete any of them at any time." },
  { key: "scheduledTasks", title: "Scheduled tasks", icon: CalendarClock, endpoint: "/api/scheduled-tasks", field: "title", placeholder: "Task title", note: "Runner active: due tasks execute daily via cron and catch up when you open this workspace. Results are saved as documents with run history." },
] as const;
export default function WorkspacePage() {
  const { data: session, isPending } = authClient.useSession();
  const [data, setData] = useState<Record<string, Row[]>>({});
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState("");
  const load = useCallback(async () => {
    try {
      const next: Record<string, Row[]> = {};
      for (const s of sections) {
        const r = await fetch(s.endpoint, { cache: "no-store" });
        const p = await r.json() as Record<string, Row[] | string>;
        if (!r.ok) throw new Error(String(p.error || "Could not load workspace."));
        next[s.key] = (p[s.key] as Row[]) ?? [];
      }
      setData(next); setError("");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not load workspace."); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial account data load
  useEffect(() => { if (session?.user) void load(); }, [session, load]);
  async function create(key: string, endpoint: string, field: string) {
    const value = (inputs[key] || "").trim(); if (!value || saving) return; setSaving(key);
    const payload: Record<string, unknown> = key === "scheduledTasks" ? { title: value, prompt: value, intervalMinutes: 1440 } : { [field]: value };
    const r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const p = await r.json().catch(() => ({})) as { error?: string };
    setSaving("");
    if (!r.ok) { setError(p.error || "Could not create."); return; }
    setInputs({ ...inputs, [key]: "" }); setNotice("Saved."); void load();
  }
  async function remove(endpoint: string, id: string) {
    const r = await fetch(`${endpoint}/${id}`, { method: "DELETE" });
    if (!r.ok) { setError("Could not delete."); return; }
    setNotice("Deleted."); void load();
  }
  return <main className="samura-studio-shell min-h-dvh px-4 py-8 text-white sm:px-8"><div className="mx-auto max-w-6xl">
    <nav className="samura-studio-nav" aria-label="Workspace navigation"><Link href="/chat" className="samura-studio-brand"><span className="samura-studio-brand-mark"><Sparkles size={19}/></span><span>SAMURA <span className="text-teal-200">STUDIO</span></span></Link><Link href="/studio">All tools</Link></nav>
    <Link href="/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft size={16}/> Back to Studio</Link>
    <header className="mb-8 mt-8"><p className="text-xs font-bold uppercase tracking-[0.22em] text-teal-200">Workspace</p><h1 className="mt-2 text-3xl font-semibold sm:text-5xl">Projects, memory and assistants.</h1><p className="mt-4 text-sm leading-7 text-slate-400">Everything here belongs to your account only. Other users cannot see it.</p></header>
    {isPending ? <WorkspaceSkeleton /> : !session?.user ? <p className="text-slate-300">Please <Link className="text-teal-200 underline" href="/login">sign in</Link> to use your workspace.</p> : <>
    {error && <p role="alert" className="mb-4 rounded-xl border border-red-300/30 bg-red-400/10 px-4 py-3 text-sm text-red-100">{error}</p>}
    {notice && <p role="status" className="samura-success-pop mb-4 flex items-center gap-2 rounded-xl border border-teal-300/30 bg-teal-400/10 px-4 py-3 text-sm text-teal-100"><CheckCircle2 size={16} aria-hidden="true"/>{notice}</p>}
    <div className="grid gap-4 md:grid-cols-2">
      {sections.map(s => { const Icon = s.icon; return <section key={s.key} className="rounded-3xl border border-white/10 bg-white/[0.035] p-6">
        <div className="mb-3 flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-white/10 text-teal-200"><Icon size={19}/></span><h2 className="text-xl font-semibold">{s.title}</h2></div>
        <p className="mb-4 text-sm leading-6 text-slate-400">{s.note}</p>
        <div className="mb-4 flex gap-2"><input aria-label={s.placeholder} value={inputs[s.key] || ""} onChange={e => setInputs({ ...inputs, [s.key]: e.target.value })} placeholder={s.placeholder} className="min-w-0 flex-1 rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-sm text-white placeholder:text-slate-500"/><button onClick={() => void create(s.key, s.endpoint, s.field)} disabled={saving === s.key} aria-busy={saving === s.key} className="samura-press min-h-11 min-w-20 rounded-xl bg-teal-300 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-60">{saving === s.key ? "Saving…" : "Add"}</button></div>
        <ul className="space-y-2">{(data[s.key] ?? []).map(row => <li key={row.id} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 px-3 py-2 text-sm"><span className="min-w-0 truncate">{row.name || row.title || row.content}{row.nextRunAt ? <span className="block text-xs text-slate-500">Next: {new Date(row.nextRunAt).toLocaleString()}</span> : null}</span><button aria-label={"Delete " + (row.name || row.title || row.content || "item")} onClick={() => void remove(s.endpoint, row.id)} className="grid min-h-11 min-w-11 place-items-center text-slate-400 hover:text-red-200"><Trash2 size={16}/></button></li>)}{(data[s.key] ?? []).length === 0 && <li className="text-sm text-slate-500">Nothing here yet.</li>}</ul>
      </section>; })}
    </div>
    <section className="mt-4 rounded-3xl border border-white/10 bg-white/[0.035] p-6"><h2 className="text-xl font-semibold">Your data</h2><p className="mt-2 text-sm leading-6 text-slate-400">Download a full JSON export of your account data. Account deletion is available through the API with an explicit confirmation phrase.</p><a href="/api/account/export" className="mt-4 inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-3 text-sm hover:border-teal-200/30"><Download size={16}/> Export my data</a></section>
    </>}
  </div></main>;
}
