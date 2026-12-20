"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowLeft, Bot, Clock3, History, LoaderCircle, Play, RotateCcw, ShieldCheck } from "lucide-react";

type Trace = { tool: string; detail: string; ok: boolean };
type Handoff = { role: string; tool: string; ok: boolean; detail: string };
type BrowserEvidence = { finalUrl: string; status: number; title: string; bytes: number; contentHash: string; fetchedAt: string };
type RunSummary = {
  runId: string; goal: string; state: string; attempt: number; maxAttempts: number;
  checkpoints: Array<{ state: string; at: string; detail: string }>;
  answer?: string | null; proposedDescription?: string | null; error?: string | null;
  nextRetryAt?: string | null; createdAt: string; resumable: boolean;
  verification?: { ok: boolean; problems: string[] } | null;
};
type Result = {
  status: string; answer?: string; sources?: Array<{ title: string; url: string }>;
  trace?: Trace[]; handoffs?: Handoff[]; browserEvidence?: BrowserEvidence[];
  proposedAction?: unknown; proposedDescription?: string; executed?: string;
  verification?: { ok: boolean; problems: string[] }; run?: RunSummary; historyDegraded?: boolean;
};

const stateTone = (state: string) =>
  state === "delivered" ? "border-teal-300/25 bg-teal-300/10 text-teal-200"
  : state === "failed" || state === "blocked" ? "border-amber-300/25 bg-amber-300/10 text-amber-200"
  : "border-white/15 bg-white/[0.04] text-slate-300";

export default function AgentPage() {
  const [goal, setGoal] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [history, setHistory] = useState<RunSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const loadHistory = useCallback(async () => {
    try {
      const response = await fetch("/api/agent/runs", { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (response.ok && Array.isArray(data.runs)) setHistory(data.runs as RunSummary[]);
    } catch { /* history is best effort until signed in */ }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/agent/runs", { cache: "no-store" })
      .then((response) => response.json().catch(() => ({})))
      .then((data) => { if (!cancelled && Array.isArray(data.runs)) setHistory(data.runs as RunSummary[]); })
      .catch(() => { /* history is best effort until signed in */ });
    return () => { cancelled = true; };
  }, []);

  async function call(payload: unknown) {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Agent could not complete this goal.");
      setResult(data as Result);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Agent failed."); }
    finally { setLoading(false); void loadHistory(); }
  }
  function submit(event: FormEvent) { event.preventDefault(); if (goal.trim().length >= 3 && !loading) { setResult(null); void call({ goal: goal.trim() }); } }
  function queue() { if (goal.trim().length >= 3 && !loading) { setResult(null); void call({ goal: goal.trim(), queueOnly: true }); } }

  return (
    <main className="samura-studio-shell min-h-dvh bg-[#080b12] px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-4xl">
        <Link href="/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft size={16}/> Back to Studio</Link>
        <header className="mb-8 mt-8">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-teal-300/20 bg-teal-300/10 text-teal-200"><Bot size={21}/></div>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-teal-200">SAMURA Agent</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-5xl">Give it a goal. It uses real tools.</h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-400">A supervisor delegates to specialist roles that run in parallel: researcher, browser operator, workspace analyst, developer and operations. Every run is stored with checkpoints, handoffs and evidence, so it survives a restart and can resume after a block or failure. Name a public HTTPS page and the browser operator reads it with a verifiable evidence trace. Queue a goal and the background worker runs it while you are away. Anything that writes, publishes, deploys, deletes, spends or contacts people stops for your approval first.</p>
        </header>
        <form onSubmit={submit} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:p-4">
          <label htmlFor="agent-goal" className="mb-2 block text-xs font-semibold text-slate-300">Goal</label>
          <textarea id="agent-goal" value={goal} onChange={e => setGoal(e.target.value)} maxLength={2000} rows={3} placeholder="Example: Read https://example.com and summarise what the page proves, with evidence." className="w-full resize-y rounded-xl border border-white/10 bg-[#0b0f18] px-4 py-3 text-sm leading-6 text-white outline-none placeholder:text-slate-600 focus:border-teal-200/40"/>
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={queue} disabled={loading || goal.trim().length < 3} className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-white/[0.06] disabled:opacity-40"><Clock3 size={15}/> Queue for later</button>
            <button type="submit" disabled={loading || goal.trim().length < 3} className="inline-flex items-center gap-2 rounded-xl bg-teal-200 px-4 py-2.5 text-xs font-bold text-[#07120e] hover:bg-white disabled:opacity-40">{loading ? <LoaderCircle size={15} className="animate-spin"/> : <Play size={15}/>} {loading ? "Agent working..." : "Run agent"}</button>
          </div>
        </form>
        {error && <div role="alert" className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-4 py-3 text-sm text-amber-100">{error}</div>}
        {result?.status === "queued" && result.run && <p className="mt-5 rounded-xl border border-teal-300/25 bg-teal-300/[0.06] px-4 py-3 text-sm text-teal-100">Queued as run {result.run.runId.slice(0, 8)}. The background worker starts it without you waiting, and cron recovery picks it up if a start is lost. Anything gated stops for your approval.</p>}
        {result?.historyDegraded && <p className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-4 py-3 text-sm text-amber-100">This run finished, but saving its history was degraded. The answer above is still yours.</p>}
        {result?.run && result.status !== "queued" && <section aria-label="Run checkpoints" className="mt-5 rounded-2xl border border-white/10 bg-white/[0.02] p-4"><p className="text-xs font-bold uppercase tracking-widest text-slate-400">Run {result.run.runId.slice(0, 8)} · {result.run.state.replace(/_/g, " ")} · attempt {result.run.attempt} of {result.run.maxAttempts}</p><ol className="mt-3 space-y-2">{result.run.checkpoints.map((c, i) => <li key={i} className="flex gap-3 text-xs leading-5 text-slate-300"><span className={"shrink-0 rounded-full border px-2 py-0.5 font-semibold capitalize " + stateTone(c.state)}>{c.state.replace(/_/g, " ")}</span><span className="min-w-0 break-words">{c.detail}</span></li>)}</ol>{result.verification && <p className={"mt-3 text-xs font-semibold " + (result.verification.ok ? "text-teal-200" : "text-amber-200")}>{result.verification.ok ? "Verified against evidence." : "Verification warnings: " + result.verification.problems.join(" ")}</p>}</section>}
        {result?.handoffs && result.handoffs.length > 0 && <section aria-label="Workforce handoffs" className="mt-5 rounded-2xl border border-white/10 bg-white/[0.02] p-4"><p className="mb-3 text-xs font-bold uppercase tracking-widest text-slate-400">Workforce handoffs</p><ul className="space-y-2">{result.handoffs.map((h, i) => <li key={i} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs leading-5 text-slate-300"><span className="font-semibold capitalize text-teal-200">{h.role.replace(/_/g, " ")}</span><span className={h.ok ? "text-teal-200" : "text-amber-200"}>{h.ok ? "done" : "failed"}</span><span className="min-w-0 break-words">{h.detail}</span></li>)}</ul></section>}
        {result?.browserEvidence && result.browserEvidence.length > 0 && <section aria-label="Browser evidence" className="mt-5 rounded-2xl border border-white/10 bg-white/[0.02] p-4"><p className="mb-3 text-xs font-bold uppercase tracking-widest text-slate-400">Browser evidence</p><ul className="space-y-3">{result.browserEvidence.map((b, i) => <li key={i} className="text-xs leading-5 text-slate-300"><a href={b.finalUrl} target="_blank" rel="noreferrer" className="break-all font-semibold text-teal-200 underline-offset-2 hover:underline">{b.title || b.finalUrl}</a><span className="mt-1 block break-words text-slate-400">Status {b.status} · {b.bytes} bytes · sha256 {b.contentHash.slice(0, 16)} · fetched {new Date(b.fetchedAt).toLocaleString()}</span></li>)}</ul></section>}
        {result?.answer && <article className="prose prose-invert mt-5 max-w-none break-words rounded-2xl border border-white/10 bg-white/[0.02] p-5 text-sm leading-7"><ReactMarkdown remarkPlugins={[remarkGfm]}>{result.answer}</ReactMarkdown></article>}
        {result?.sources && result.sources.length > 0 && <div className="mt-4 rounded-2xl border border-white/10 p-4"><p className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400">Sources</p><ul className="space-y-1.5 text-sm">{result.sources.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer" className="break-all text-teal-200 underline-offset-2 hover:underline">{s.title || s.url}</a></li>)}</ul></div>}
        {result?.status === "needs_approval" && result.proposedAction != null && (
          <div className="mt-5 rounded-2xl border border-amber-300/25 bg-amber-300/[0.05] p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-amber-100"><ShieldCheck size={16}/> Approval needed before writing</p>
            <p className="mt-1.5 break-words text-sm text-slate-300">{result.proposedDescription}</p>
            <button disabled={loading} onClick={() => void call({ approvedAction: result.proposedAction, runId: result.run?.runId })} className="mt-3 rounded-xl bg-teal-200 px-4 py-2.5 text-xs font-bold text-[#07120e] hover:bg-white disabled:opacity-40">Approve and execute</button>
          </div>)}
        {result?.executed && <p className="mt-5 rounded-xl border border-teal-300/25 bg-teal-300/[0.06] px-4 py-3 text-sm text-teal-100">Executed: {result.executed}</p>}
        <section aria-label="Run history" className="mt-10">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-400"><History size={14}/> Run history</p>
          {history.length === 0
            ? <p className="mt-3 text-sm leading-6 text-slate-500">No stored runs yet. Run a goal or queue one and it will stay here across restarts, with checkpoints, evidence and resume.</p>
            : <ul className="mt-4 space-y-3">{history.map((run) => (
              <li key={run.runId} className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={"rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize " + stateTone(run.state)}>{run.state.replace(/_/g, " ")}</span>
                  <span className="text-[11px] text-slate-500">Run {run.runId.slice(0, 8)} · attempt {run.attempt} of {run.maxAttempts} · {new Date(run.createdAt).toLocaleString()}</span>
                </div>
                <p className="mt-2 break-words text-sm leading-6 text-slate-200">{run.goal}</p>
                {run.error && <p className="mt-1 break-words text-xs leading-5 text-amber-200">{run.error}</p>}
                {run.state === "needs_approval" && run.proposedDescription && <p className="mt-1 break-words text-xs leading-5 text-slate-400">Waiting for approval: {run.proposedDescription}</p>}
                {run.resumable && (
                  <button disabled={loading} onClick={() => { setResult(null); void call({ resumeRunId: run.runId }); }} className="mt-3 inline-flex items-center gap-2 rounded-xl bg-teal-200 px-3.5 py-2 text-xs font-bold text-[#07120e] hover:bg-white disabled:opacity-40">
                    <RotateCcw size={14}/> {run.state === "queued" ? "Start run" : "Resume run"}
                  </button>)}
              </li>))}
            </ul>}
        </section>
      </div>
    </main>
  );
}
