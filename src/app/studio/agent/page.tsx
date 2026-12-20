"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowLeft, Bot, ChevronDown, Clock3, Download, History, LoaderCircle, Play, RotateCcw, ShieldCheck } from "lucide-react";
import { buildFileBundle, extractCodeFiles } from "@/lib/ai/complete-output";

type Trace = { tool: string; detail: string; ok: boolean };
type Handoff = { role: string; tool: string; ok: boolean; detail: string };
type BrowserEvidence = { finalUrl: string; status: number; title: string; bytes: number; contentHash: string; fetchedAt: string };
type RunSummary = {
  runId: string; goal: string; state: string; attempt: number; maxAttempts: number;
  checkpoints: Array<{ state: string; at: string; detail: string }>;
  answer?: string | null; proposedAction?: unknown; proposedDescription?: string | null; error?: string | null;
  nextRetryAt?: string | null; createdAt: string; resumable: boolean;
  hasAnswer?: boolean; answerChars?: number;
  sources?: Array<{ title: string; url: string }>;
  handoffs?: Handoff[]; browserEvidence?: BrowserEvidence[];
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


function downloadText(filename: string, text: string) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.split("/").pop() || filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/** Complete files inside a delivered answer, downloadable on mobile.
 *  Incomplete fragments are named honestly, never sold as runnable. */
function FileCards({ content }: { content: string }) {
  const files = extractCodeFiles(content);
  const complete = files.filter((file) => file.complete);
  const incomplete = files.filter((file) => !file.complete);
  const [saved, setSaved] = useState("");
  if (!files.length) return null;
  async function saveBundle() {
    setSaved("saving");
    try {
      const response = await fetch("/api/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "SAMURA run files " + new Date().toISOString().slice(0, 10), format: "markdown", content: content.slice(0, 100_000) }),
      });
      if (!response.ok) throw new Error("save failed");
      setSaved("saved");
    } catch { setSaved("failed"); }
  }
  return (
    <div className="mt-4 rounded-2xl border border-teal-300/20 bg-teal-300/[0.04] p-3" aria-label="Files in this result">
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-teal-200">
        {complete.length} complete {complete.length === 1 ? "file" : "files"}, ready to download
      </p>
      {incomplete.length > 0 && (
        <p className="mt-2 rounded-xl border border-amber-300/25 bg-amber-300/[0.06] px-3 py-2 text-xs leading-5 text-amber-100">
          {incomplete.length} incomplete {incomplete.length === 1 ? "fragment was" : "fragments were"} stored with this run and {incomplete.length === 1 ? "is" : "are"} not presented as runnable. Run the goal again for a complete set.
        </p>)}
      <ul className="mt-2 grid gap-1.5">
        {complete.map((file) => (
          <li key={file.path} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 px-3 py-2">
            <span className="min-w-0 break-all font-mono text-xs text-slate-200">{file.path}</span>
            <button type="button" onClick={() => downloadText(file.path, file.content)} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-teal-200 hover:bg-white/[0.06]">
              <Download size={14} /> Download
            </button>
          </li>))}
      </ul>
      {complete.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => downloadText("samura-run-files.txt", buildFileBundle(complete))} className="min-h-11 rounded-xl bg-teal-200 px-4 text-xs font-bold text-[#07120e] hover:bg-white">
            Download all files
          </button>
          <button type="button" onClick={() => void saveBundle()} disabled={saved === "saving" || saved === "saved"} className="min-h-11 rounded-xl border border-white/15 px-4 text-xs font-semibold text-slate-200 hover:bg-white/[0.05] disabled:opacity-50">
            {saved === "saved" ? "Saved to Documents" : saved === "saving" ? "Saving" : saved === "failed" ? "Save failed, try again" : "Save to Documents"}
          </button>
        </div>)}
    </div>
  );
}

/** Full stored result of one run: checkpoints, verification, answer, files. */
function RunDetailView({ run }: { run: RunSummary }) {
  return (
    <div className="mt-4 border-t border-white/10 pt-4">
      {run.checkpoints.length > 0 && (
        <ol className="space-y-2" aria-label="Run checkpoints">
          {run.checkpoints.map((c, i) => (
            <li key={i} className="flex gap-3 text-xs leading-5 text-slate-300">
              <span className={"shrink-0 rounded-full border px-2 py-0.5 font-semibold capitalize " + stateTone(c.state)}>{c.state.replace(/_/g, " ")}</span>
              <span className="min-w-0 break-words">{c.detail}</span>
            </li>))}
        </ol>)}
      {run.verification && (
        <p className={"mt-3 text-xs font-semibold " + (run.verification.ok ? "text-teal-200" : "text-amber-200")}>
          {run.verification.ok ? "Verified against evidence." : "Verification warnings: " + run.verification.problems.join(" ")}
        </p>)}
      {run.answer
        ? <>
            <article className="prose prose-invert mt-4 max-w-none break-words rounded-2xl border border-white/10 bg-black/20 p-4 text-sm leading-7">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{run.answer}</ReactMarkdown>
            </article>
            <FileCards content={run.answer} />
          </>
        : <p className="mt-4 text-sm leading-6 text-slate-400">No delivered answer stored for this run yet.</p>}
      {run.sources && run.sources.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400">Sources</p>
          <ul className="space-y-1.5 text-sm">{run.sources.map((source) => (
            <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer" className="break-all text-teal-200 underline-offset-2 hover:underline">{source.title || source.url}</a></li>))}
          </ul>
        </div>)}
    </div>
  );
}

export default function AgentPage() {
  const [goal, setGoal] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [history, setHistory] = useState<RunSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [openRunId, setOpenRunId] = useState("");
  const [detail, setDetail] = useState<RunSummary | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState("");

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

  const hasActiveRun = history.some((run) => ["queued", "planning", "executing", "verifying", "correcting"].includes(run.state));
  useEffect(() => {
    if (!hasActiveRun) return;
    const timer = setInterval(() => { void loadHistory(); }, 10_000);
    return () => clearInterval(timer);
  }, [hasActiveRun, loadHistory]);

  async function openRun(run: RunSummary) {
    if (openRunId === run.runId) { setOpenRunId(""); setDetail(null); return; }
    setOpenRunId(run.runId); setDetail(null); setDetailError(""); setDetailLoading(true);
    try {
      const response = await fetch("/api/agent/runs/" + encodeURIComponent(run.runId), { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.run) throw new Error(data.error ?? "Could not open this run.");
      setDetail(data.run as RunSummary);
    } catch (cause) { setDetailError(cause instanceof Error ? cause.message : "Could not open this run."); }
    finally { setDetailLoading(false); }
  }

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
  function submit(event: FormEvent) { event.preventDefault(); if (loading) return; if (goal.trim().length < 3) { setError("Type your goal first, at least a few words, then tap Run agent."); return; } setResult(null); void call({ goal: goal.trim() }); }
  function queue() { if (loading) return; if (goal.trim().length < 3) { setError("Type your goal first, at least a few words, then tap Queue for later."); return; } setResult(null); void call({ goal: goal.trim(), queueOnly: true }); }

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
          <p className="mt-3 text-xs text-slate-400">{goal.trim().length < 3 ? "Type a goal, then Run agent now or Queue it for the background worker." : "Ready. Run now, or queue it and close the app."}</p><div className="mt-3 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={queue} disabled={loading} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-xs font-bold text-slate-200 hover:bg-white/[0.06] disabled:opacity-40"><Clock3 size={15}/> Queue for later</button>
            <button type="submit" disabled={loading} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-200 px-4 py-2.5 text-xs font-bold text-[#07120e] hover:bg-white disabled:opacity-40">{loading ? <LoaderCircle size={15} className="animate-spin"/> : <Play size={15}/>} {loading ? "Agent working..." : "Run agent"}</button>
          </div>
        </form>
        {error && <div role="alert" className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-4 py-3 text-sm text-amber-100">{error}</div>}
        {result?.status === "queued" && result.run && <p className="mt-5 rounded-xl border border-teal-300/25 bg-teal-300/[0.06] px-4 py-3 text-sm text-teal-100">Queued as run {result.run.runId.slice(0, 8)}. The background worker starts it without you waiting, and cron recovery picks it up if a start is lost. Anything gated stops for your approval.</p>}
        {result?.historyDegraded && <p className="mt-4 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-4 py-3 text-sm text-amber-100">This run finished, but saving its history was degraded. The answer above is still yours.</p>}
        {result?.run && result.status !== "queued" && <section aria-label="Run checkpoints" className="mt-5 rounded-2xl border border-white/10 bg-white/[0.02] p-4"><p className="text-xs font-bold uppercase tracking-widest text-slate-400">Run {result.run.runId.slice(0, 8)} · {result.run.state.replace(/_/g, " ")} · attempt {result.run.attempt} of {result.run.maxAttempts}</p><ol className="mt-3 space-y-2">{result.run.checkpoints.map((c, i) => <li key={i} className="flex gap-3 text-xs leading-5 text-slate-300"><span className={"shrink-0 rounded-full border px-2 py-0.5 font-semibold capitalize " + stateTone(c.state)}>{c.state.replace(/_/g, " ")}</span><span className="min-w-0 break-words">{c.detail}</span></li>)}</ol>{result.verification && <p className={"mt-3 text-xs font-semibold " + (result.verification.ok ? "text-teal-200" : "text-amber-200")}>{result.verification.ok ? "Verified against evidence." : "Verification warnings: " + result.verification.problems.join(" ")}</p>}</section>}
        {result?.handoffs && result.handoffs.length > 0 && <section aria-label="Workforce handoffs" className="mt-5 rounded-2xl border border-white/10 bg-white/[0.02] p-4"><p className="mb-3 text-xs font-bold uppercase tracking-widest text-slate-400">Workforce handoffs</p><ul className="space-y-2">{result.handoffs.map((h, i) => <li key={i} className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-xs leading-5 text-slate-300"><span className="font-semibold capitalize text-teal-200">{h.role.replace(/_/g, " ")}</span><span className={h.ok ? "text-teal-200" : "text-amber-200"}>{h.ok ? "done" : "failed"}</span><span className="min-w-0 break-words">{h.detail}</span></li>)}</ul></section>}
        {result?.browserEvidence && result.browserEvidence.length > 0 && <section aria-label="Browser evidence" className="mt-5 rounded-2xl border border-white/10 bg-white/[0.02] p-4"><p className="mb-3 text-xs font-bold uppercase tracking-widest text-slate-400">Browser evidence</p><ul className="space-y-3">{result.browserEvidence.map((b, i) => <li key={i} className="text-xs leading-5 text-slate-300"><a href={b.finalUrl} target="_blank" rel="noreferrer" className="break-all font-semibold text-teal-200 underline-offset-2 hover:underline">{b.title || b.finalUrl}</a><span className="mt-1 block break-words text-slate-400">Status {b.status} · {b.bytes} bytes · sha256 {b.contentHash.slice(0, 16)} · fetched {new Date(b.fetchedAt).toLocaleString()}</span></li>)}</ul></section>}
        {result?.answer && <><article className="prose prose-invert mt-5 max-w-none break-words rounded-2xl border border-white/10 bg-white/[0.02] p-5 text-sm leading-7"><ReactMarkdown remarkPlugins={[remarkGfm]}>{result.answer}</ReactMarkdown></article><FileCards content={result.answer} /></>}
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
                <button type="button" onClick={() => void openRun(run)} aria-expanded={openRunId === run.runId} className="mt-2 flex min-h-11 w-full items-start justify-between gap-3 rounded-xl text-left">
                  <span className="min-w-0 break-words text-sm leading-6 text-slate-200">{run.goal}</span>
                  <ChevronDown size={18} className={"mt-1 shrink-0 text-teal-200 transition-transform " + (openRunId === run.runId ? "rotate-180" : "")} />
                </button>
                <button type="button" onClick={() => void openRun(run)} aria-expanded={openRunId === run.runId} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-200 px-4 text-xs font-bold text-[#07120e] hover:bg-white">
                  {openRunId === run.runId ? "Close result" : run.state === "delivered" || run.hasAnswer ? "Open result and files" : "Open run"}
                </button>
                {openRunId === run.runId && detailLoading && <p className="mt-3 flex items-center gap-2 text-sm text-slate-400"><LoaderCircle size={15} className="animate-spin" /> Opening result...</p>}
                {openRunId === run.runId && detailError && <p role="alert" className="mt-3 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-3 py-2 text-sm text-amber-100">{detailError}</p>}
                {openRunId === run.runId && detail && detail.runId === run.runId && <RunDetailView run={detail} />}
                {run.error && <p className="mt-1 break-words text-xs leading-5 text-amber-200">{run.error}</p>}
                {run.state === "needs_approval" && run.proposedDescription && <div className="mt-3 rounded-xl border border-amber-300/25 bg-amber-300/[0.05] p-3"><p className="break-words text-xs leading-5 text-slate-300">Waiting for approval: {run.proposedDescription}</p>{run.proposedAction != null && <button type="button" disabled={loading} onClick={() => void call({ approvedAction: run.proposedAction, runId: run.runId })} className="mt-3 min-h-11 rounded-xl bg-teal-200 px-4 text-xs font-bold text-[#07120e] hover:bg-white disabled:opacity-40">Approve and execute</button>}</div>}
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
