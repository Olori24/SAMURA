"use client";
import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowLeft, Bot, ChevronDown, Clock3, Download, History, LoaderCircle, Play, RotateCcw, ShieldCheck, Trash2 } from "lucide-react";
import { buildRunExport } from "@/lib/agent/sandbox";
import { runArtifacts, workforceMetrics } from "@/lib/agent/run-insights";
import { buildFileBundle, extractCodeFiles } from "@/lib/ai/complete-output";

type Trace = { tool: string; detail: string; ok: boolean };
type Handoff = { role: string; tool: string; ok: boolean; detail: string };
type BrowserEvidence = { finalUrl: string; status: number; title: string; bytes: number; contentHash: string; fetchedAt: string };
type SandboxManifest = {
  sandboxId: string; mode: string;
  workspace: { scope: string; ownerScoped: boolean; sharedFiles: boolean };
  network: { policy: string; privateRangesBlocked: boolean };
  terminal: { policy: string; network: boolean; timeoutSeconds: number };
  tools: string[]; approvals: string[];
  limits: { maxAttempts: number; maxStoredAnswerChars: number; maxTraceEntries: number; maxEvidenceEntries: number; workerDeadlineSeconds: number };
  createdAt: string; expiresAt: string | null; destroyedAt: string | null;
};
type SandboxEvent = { at: string | null; kind: string; label: string; detail: string; ok: boolean | null };
type RunSummary = {
  runId: string; goal: string; state: string; attempt: number; maxAttempts: number;
  checkpoints: Array<{ state: string; at: string; detail: string }>;
  answer?: string | null; proposedAction?: unknown; proposedDescription?: string | null; error?: string | null;
  nextRetryAt?: string | null; createdAt: string; resumable: boolean;
  hasAnswer?: boolean; answerChars?: number;
  sources?: Array<{ title: string; url: string }>;
  handoffs?: Handoff[]; browserEvidence?: BrowserEvidence[];
  verification?: { ok: boolean; problems: string[] } | null;
  trace?: Trace[];
  sandbox?: SandboxManifest; sandboxRecorded?: boolean;
  retention?: { expiresAt: string | null; destroyEligible: boolean; label: string };
  eventLog?: SandboxEvent[];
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


function downloadText(filename: string, text: string, type = "text/plain;charset=utf-8") {
  const blob = new Blob([text], { type });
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


/** Sandbox boundary, event log, export and destroy for one opened run. */
function SandboxPanel({ run, onDestroyed }: { run: RunSummary; onDestroyed: (runId: string) => void }) {
  const [confirming, setConfirming] = useState(false);
  const [destroying, setDestroying] = useState(false);
  const [destroyError, setDestroyError] = useState("");
  const sandbox = run.sandbox;
  if (!sandbox) return null;
  const active = ["planning", "executing", "verifying", "correcting"].includes(run.state);
  function exportRecord() {
    const files = run.answer
      ? extractCodeFiles(run.answer).filter((file) => file.complete).map((file) => ({ path: file.path, content: file.content }))
      : [];
    const record = buildRunExport(run as unknown as Record<string, unknown>, files);
    downloadText("samura-run-" + run.runId.slice(0, 8) + ".json", JSON.stringify(record, null, 2), "application/json;charset=utf-8");
  }
  async function destroy() {
    setDestroying(true); setDestroyError("");
    try {
      const response = await fetch("/api/agent/runs/" + encodeURIComponent(run.runId), {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DESTROY" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.destroyed) throw new Error(data.error ?? "Destroy failed. Nothing was deleted.");
      onDestroyed(run.runId);
    } catch (cause) {
      setDestroyError(cause instanceof Error ? cause.message : "Destroy failed. Nothing was deleted.");
      setDestroying(false);
    }
  }
  return (
    <section aria-label="Sandbox" className="mt-4 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-400"><ShieldCheck size={14}/> Sandbox</p>
      <dl className="mt-3 grid gap-2 text-xs leading-5 text-slate-300 sm:grid-cols-2">
        <div><dt className="font-semibold text-slate-400">Workspace</dt><dd>Logical workspace for this run only, owner scoped, no shared files. Sandbox {sandbox.sandboxId.slice(0, 18)}.</dd></div>
        <div><dt className="font-semibold text-slate-400">Network</dt><dd>Guarded public HTTPS read only. Private and reserved ranges blocked.</dd></div>
        <div><dt className="font-semibold text-slate-400">Terminal</dt><dd>Browser JavaScript worker only, no network, {sandbox.terminal.timeoutSeconds} second limit.</dd></div>
        <div><dt className="font-semibold text-slate-400">Read tools</dt><dd>{sandbox.tools.length} allowed{sandbox.tools.length ? ": " + sandbox.tools.map((tool) => tool.replace(/_/g, " ")).join(", ") : ". This run planned no read tools."}</dd></div>
        <div><dt className="font-semibold text-slate-400">Approval gates</dt><dd>{sandbox.approvals.map((item) => item.replace(/_/g, " ")).join(", ")} stop for your approval.</dd></div>
        <div><dt className="font-semibold text-slate-400">Limits and retention</dt><dd>Up to {sandbox.limits.maxAttempts} attempts, {sandbox.limits.workerDeadlineSeconds} second worker deadline. {run.retention?.label ?? "Retention starts when this run finishes."}</dd></div>
      </dl>
      {!run.sandboxRecorded && <p className="mt-3 text-xs leading-5 text-amber-200">This run predates the stored sandbox manifest. The boundary above is the current policy derived for display, not a manifest saved with the run.</p>}
      <p className="mt-3 text-xs leading-5 text-slate-400">Honest limit: this is a logical sandbox today, not a separate virtual computer. A real virtual computer needs an approved provider that proves isolation, egress control, secret handling, snapshot restore, destroy verification and cost caps.</p>
      {run.eventLog && run.eventLog.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Event log</p>
          <ol className="mt-2 space-y-1.5" aria-label="Run event log">
            {run.eventLog.map((event, i) => (
              <li key={i} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs leading-5 text-slate-300">
                <span className="shrink-0 text-slate-500">{event.at ? new Date(event.at).toLocaleString() : "Time not recorded"}</span>
                <span className="shrink-0 font-semibold capitalize text-teal-200">{event.label}</span>
                {event.ok !== null && <span className={event.ok ? "text-teal-200" : "text-amber-200"}>{event.ok ? "ok" : "failed"}</span>}
                <span className="min-w-0 break-words">{event.detail}</span>
              </li>))}
          </ol>
        </div>)}
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={exportRecord} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/15 px-4 text-xs font-semibold text-slate-200 hover:bg-white/[0.05]">
          <Download size={14}/> Download run record
        </button>
        {!confirming && (
          <button type="button" onClick={() => { setConfirming(true); setDestroyError(""); }} disabled={active} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-red-300/30 bg-red-300/[0.06] px-4 text-xs font-bold text-red-200 hover:bg-red-300/[0.12] disabled:opacity-40">
            <Trash2 size={14}/> Destroy sandbox
          </button>)}
      </div>
      {active && <p className="mt-2 text-xs leading-5 text-slate-400">Destroy unlocks when this run finishes, or if its heartbeat goes stale.</p>}
      {confirming && (
        <div role="alert" className="mt-3 rounded-xl border border-red-300/25 bg-red-300/[0.05] p-3">
          <p className="text-sm font-semibold text-red-100">Destroy this run sandbox permanently?</p>
          <p className="mt-1.5 text-xs leading-5 text-slate-300">This deletes the goal, checkpoints, tool trace, handoffs, browser evidence, verification, answer and files stored for this run. Download the run record first if you want to keep them. An audit tombstone stays with the run id, the destroy event, the actor and the time. It holds no goal or answer content. This cannot be undone.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => void destroy()} disabled={destroying} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-red-300 px-4 text-xs font-bold text-[#1a0505] hover:bg-white disabled:opacity-40">
              {destroying ? <LoaderCircle size={14} className="animate-spin"/> : <Trash2 size={14}/>} {destroying ? "Destroying" : "Confirm destroy"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={destroying} className="min-h-11 rounded-xl border border-white/15 px-4 text-xs font-semibold text-slate-200 hover:bg-white/[0.05] disabled:opacity-40">Keep this run</button>
          </div>
        </div>)}
      {destroyError && <p role="alert" className="mt-3 rounded-xl border border-amber-300/20 bg-amber-300/[0.06] px-3 py-2 text-sm text-amber-100">{destroyError}</p>}
    </section>
  );
}

/** Workforce metrics and shared artifact list from stored run data. */
function RunInsights({ run }: { run: RunSummary }) {
  const metrics = workforceMetrics(run);
  const artifacts = runArtifacts(run);
  return (
    <section aria-label="Workforce metrics and run artifacts" className="mt-4 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <p className="text-xs font-bold uppercase tracking-widest text-slate-400">Workforce metrics</p>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-xs leading-5 text-slate-300 sm:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-black/20 p-3"><dt className="text-slate-500">Handoffs</dt><dd className="mt-1 text-base font-bold text-white">{metrics.totalHandoffs}</dd></div>
        <div className="rounded-xl border border-white/10 bg-black/20 p-3"><dt className="text-slate-500">Succeeded</dt><dd className="mt-1 text-base font-bold text-teal-200">{metrics.succeeded}{metrics.successRatePercent !== null ? " (" + metrics.successRatePercent + "%)" : ""}</dd></div>
        <div className="rounded-xl border border-white/10 bg-black/20 p-3"><dt className="text-slate-500">Failed</dt><dd className="mt-1 text-base font-bold text-amber-200">{metrics.failed}</dd></div>
        <div className="rounded-xl border border-white/10 bg-black/20 p-3"><dt className="text-slate-500">Duration</dt><dd className="mt-1 text-base font-bold text-white">{metrics.durationSeconds === null ? "Not recorded" : metrics.durationSeconds + "s"}</dd></div>
      </dl>
      <p className="mt-3 text-xs leading-5 text-slate-400">{metrics.checkpointCount} checkpoints, {metrics.evidenceCount} browser evidence {metrics.evidenceCount === 1 ? "record" : "records"}.</p>
      {metrics.roles.length > 0
        ? <ul className="mt-3 space-y-1.5">{metrics.roles.map((role) => (
            <li key={role.role} className="flex flex-wrap gap-x-2 text-xs leading-5 text-slate-300">
              <span className="font-semibold capitalize text-teal-200">{role.role.replace(/_/g, " ")}</span>
              <span>{role.succeeded} done, {role.failed} failed</span>
              <span className="text-slate-500">via {role.tools.map((tool) => tool.replace(/_/g, " ")).join(", ")}</span>
            </li>))}</ul>
        : <p className="mt-3 text-xs leading-5 text-slate-500">No specialist handoffs stored for this run.</p>}
      <p className="mt-5 text-xs font-bold uppercase tracking-widest text-slate-400">Run artifacts</p>
      {artifacts.length > 0
        ? <ul className="mt-2 space-y-1.5">{artifacts.map((artifact, index) => (
            <li key={artifact.kind + artifact.label + index} className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-xs leading-5 text-slate-300">
              <span className="font-semibold capitalize text-teal-200">{artifact.kind.replace(/_/g, " ")}</span>{" "}
              {artifact.href
                ? <a href={artifact.href} target="_blank" rel="noreferrer" className="break-all font-semibold text-slate-100 underline-offset-2 hover:underline">{artifact.label}</a>
                : <span className="break-all font-mono text-slate-100">{artifact.label}</span>}
              <span className="block text-slate-500">{artifact.detail}</span>
            </li>))}</ul>
        : <p className="mt-2 text-xs leading-5 text-slate-500">No files, sources or browser evidence stored yet.</p>}
    </section>
  );
}

/** Full stored result of one run: checkpoints, verification, answer, files. */
function RunDetailView({ run, onDestroyed }: { run: RunSummary; onDestroyed: (runId: string) => void }) {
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
      <RunInsights run={run} />
      <SandboxPanel run={run} onDestroyed={onDestroyed} />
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
  const [destroyNotice, setDestroyNotice] = useState("");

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

  function handleDestroyed(runId: string) {
    setHistory((current) => current.filter((run) => run.runId !== runId));
    setOpenRunId(""); setDetail(null);
    setDestroyNotice("Sandbox destroyed. The run record is deleted from your history. The audit tombstone stays with no goal or answer content.");
    void loadHistory();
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
        <section aria-label="NSOS Agent internal planning" className="mb-6 rounded-2xl border border-white/10 bg-white/[0.02] p-4 sm:p-5">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400">NSOS Agent, internal planning</p>
          <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-300">A separate practice planning desk for SAMURA operations. It plans and drafts only. Money, messages, deletes, publishing and external sends need owner approval and are never executed by the agent. Do not enter SAMURA run material, documents, memories, secrets or personal records there.</p>
          <a href="https://agent.nsos.top/" target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-11 items-center rounded-xl border border-teal-300/25 bg-teal-300/[0.06] px-4 text-xs font-bold text-teal-200 hover:bg-teal-300/[0.12]">Open NSOS Agent</a>
          <p className="mt-3 text-xs leading-5 text-slate-500">Product context samura. Internal plan endpoint POST https://agent.nsos.top/api/internal. Nothing is sent from this page.</p>
        </section>
        <form onSubmit={submit} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:p-4">
          <label htmlFor="agent-goal" className="mb-2 block text-xs font-semibold text-slate-300">Goal</label>
          <textarea id="agent-goal" value={goal} onChange={e => setGoal(e.target.value)} maxLength={50000} rows={3} placeholder="Example: Read https://example.com and summarise what the page proves, with evidence." className="w-full resize-y rounded-xl border border-white/10 bg-[#0b0f18] px-4 py-3 text-sm leading-6 text-white outline-none placeholder:text-slate-600 focus:border-teal-200/40"/>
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
        {destroyNotice && <p role="status" className="mt-6 rounded-xl border border-teal-300/25 bg-teal-300/[0.06] px-4 py-3 text-sm text-teal-100">{destroyNotice}</p>}
        <section aria-label="Run history" className="mt-10">
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-400"><History size={14}/> Run history</p>
          {history.length === 0
            ? <p className="mt-3 text-sm leading-6 text-slate-500">No stored runs yet. Run a goal or queue one and it will stay here across restarts, with checkpoints, evidence and resume.</p>
            : <ul className="mt-4 space-y-3">{history.map((run) => (
              <li key={run.runId} className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={"rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize " + stateTone(run.state)}>{run.state.replace(/_/g, " ")}</span>
                  <span className="text-[11px] text-slate-500">Run {run.runId.slice(0, 8)} · attempt {run.attempt} of {run.maxAttempts} · {new Date(run.createdAt).toLocaleString()}</span>
                  {run.retention?.destroyEligible && <span className="rounded-full border border-amber-300/25 bg-amber-300/10 px-2 py-0.5 text-[11px] font-semibold text-amber-200">Past 30 day retention, destroy eligible</span>}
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
                {openRunId === run.runId && detail && detail.runId === run.runId && <RunDetailView run={detail} onDestroyed={handleDestroyed} />}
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
