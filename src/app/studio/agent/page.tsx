"use client";
import { FormEvent, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowLeft, Bot, LoaderCircle, Play, ShieldCheck } from "lucide-react";

type Trace = { tool: string; detail: string; ok: boolean };
type Result = { status: string; answer?: string; sources?: Array<{ title: string; url: string }>; trace?: Trace[]; proposedAction?: unknown; proposedDescription?: string; executed?: string; verification?: { ok: boolean; problems: string[] }; run?: { runId: string; state: string; checkpoints: Array<{ state: string; at: string; detail: string }> } };

export default function AgentPage() {
  const [goal, setGoal] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function call(payload: unknown) {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/agent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Agent could not complete this goal.");
      setResult(data as Result);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Agent failed."); }
    finally { setLoading(false); }
  }
  function submit(event: FormEvent) { event.preventDefault(); if (goal.trim().length >= 3 && !loading) { setResult(null); void call({ goal: goal.trim() }); } }

  return (
    <main className="samura-studio-shell min-h-dvh bg-[#080b12] px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-4xl">
        <Link href="/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft size={16}/> Back to Studio</Link>
        <header className="mb-8 mt-8">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-teal-300/20 bg-teal-300/10 text-teal-200"><Bot size={21}/></div>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-teal-200">SAMURA Agent</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-5xl">Give it a goal. It uses real tools.</h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-400">Give SAMURA an objective. It plans, runs read tools in parallel across web search, your workspace, connected GitHub and Vercel, verifies the answer against evidence, corrects it once if needed, then delivers with checkpoints. Anything that writes, publishes, deploys, deletes or spends stops for your approval first.</p>
        </header>
        <form onSubmit={submit} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:p-4">
          <label htmlFor="agent-goal" className="mb-2 block text-xs font-semibold text-slate-300">Goal</label>
          <textarea id="agent-goal" value={goal} onChange={e => setGoal(e.target.value)} maxLength={2000} rows={3} placeholder="Example: Research the latest Nigerian fintech funding news and save a short summary document." className="w-full resize-y rounded-xl border border-white/10 bg-[#0b0f18] px-4 py-3 text-sm leading-6 text-white outline-none placeholder:text-slate-600 focus:border-teal-200/40"/>
          <div className="mt-3 flex justify-end">
            <button type="submit" disabled={loading || goal.trim().length < 3} className="inline-flex items-center gap-2 rounded-xl bg-teal-200 px-4 py-2.5 text-xs font-bold text-[#07120e] hover:bg-white disabled:opacity-40">{loading ? <LoaderCircle size={15} className="animate-spin"/> : <Play size={15}/>} {loading ? "Agent working…" : "Run agent"}</button>
          </div>
        </form>
        {error && <div role="alert" className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-4 py-3 text-sm text-amber-100">{error}</div>}
        {result?.run && <section aria-label="Run checkpoints" className="mt-5 rounded-2xl border border-white/10 bg-white/[0.02] p-4"><p className="text-xs font-bold uppercase tracking-widest text-slate-400">Run {result.run.runId.slice(0, 8)} · {result.run.state.replace(/_/g, " ")}</p><ol className="mt-3 space-y-2">{result.run.checkpoints.map((c, i) => <li key={i} className="flex gap-3 text-xs leading-5 text-slate-300"><span className="shrink-0 rounded-full border border-teal-300/25 bg-teal-300/10 px-2 py-0.5 font-semibold capitalize text-teal-200">{c.state.replace(/_/g, " ")}</span><span>{c.detail}</span></li>)}</ol>{result.verification && <p className={"mt-3 text-xs font-semibold " + (result.verification.ok ? "text-teal-200" : "text-amber-200")}>{result.verification.ok ? "Verified against evidence." : "Verification warnings: " + result.verification.problems.join(" ")}</p>}</section>}
        {result?.trace && <ol className="mt-5 space-y-2">{result.trace.map((t, i) => <li key={i} className="rounded-xl border border-white/10 bg-white/[0.02] px-4 py-2.5 text-xs text-slate-300"><span className={t.ok ? "text-teal-200" : "text-amber-200"}>{t.ok ? "✓" : "✗"} {t.tool}</span> · {t.detail}</li>)}</ol>}
        {result?.answer && <article className="prose prose-invert mt-5 max-w-none rounded-2xl border border-white/10 bg-white/[0.02] p-5 text-sm leading-7"><ReactMarkdown remarkPlugins={[remarkGfm]}>{result.answer}</ReactMarkdown></article>}
        {result?.sources && result.sources.length > 0 && <div className="mt-4 rounded-2xl border border-white/10 p-4"><p className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400">Sources</p><ul className="space-y-1.5 text-sm">{result.sources.map(s => <li key={s.url}><a href={s.url} target="_blank" rel="noreferrer" className="text-teal-200 underline-offset-2 hover:underline">{s.title || s.url}</a></li>)}</ul></div>}
        {result?.status === "needs_approval" && result.proposedAction != null && (
          <div className="mt-5 rounded-2xl border border-amber-300/25 bg-amber-300/[0.05] p-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-amber-100"><ShieldCheck size={16}/> Approval needed before writing</p>
            <p className="mt-1.5 text-sm text-slate-300">{result.proposedDescription}</p>
            <button disabled={loading} onClick={() => void call({ approvedAction: result.proposedAction })} className="mt-3 rounded-xl bg-teal-200 px-4 py-2.5 text-xs font-bold text-[#07120e] hover:bg-white disabled:opacity-40">Approve and execute</button>
          </div>)}
        {result?.executed && <p className="mt-5 rounded-xl border border-teal-300/25 bg-teal-300/[0.06] px-4 py-3 text-sm text-teal-100">✓ Executed: {result.executed}</p>}
      </div>
    </main>
  );
}
