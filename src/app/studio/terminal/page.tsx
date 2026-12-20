"use client";
import { FormEvent, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Cable, FolderKanban, GitPullRequest, LoaderCircle, Play, ShieldCheck, Square, Terminal, Triangle } from "lucide-react";

type Line = { kind: "in" | "out" | "err" | "sys"; text: string };

const API_ROUTES = [
  "/api/health",
  "/api/capabilities",
  "/api/connectors",
  "/api/documents",
  "/api/projects",
  "/api/memories",
] as const;

const DEV_TOOLS = [
  { label: "GitHub engineering", href: "/studio/github-engine", note: "Inspect, patch, review, publish branch and draft PR. Human approval before publish.", icon: GitPullRequest },
  { label: "Connect GitHub, Vercel, MCP, Drive, Slack", href: "/studio/connect", note: "OAuth connectors and any public HTTPS MCP server. Tokens stay server side.", icon: Cable },
  { label: "Vercel deployments", href: "/studio/connect", note: "Projects and deployment states from your connected Vercel account, read only here.", icon: Triangle },
  { label: "Files and documents", href: "/studio/documents", note: "Complete files from chat save here as workspace documents you can export.", icon: FolderKanban },
] as const;

const SANDBOX_SOURCE = `
const logs = [];
const fmt = (v) => { try { return typeof v === "string" ? v : JSON.stringify(v, null, 2) ?? String(v); } catch { return String(v); } };
const console = { log: (...a) => logs.push(a.map(fmt).join(" ")), error: (...a) => logs.push("ERROR " + a.map(fmt).join(" ")), warn: (...a) => logs.push("WARN " + a.map(fmt).join(" ")) };
const fetch = () => { throw new Error("Network is disabled in the SAMURA sandbox. Use Connect tools or the API explorer."); };
const XMLHttpRequest = undefined;
const WebSocket = undefined;
const importScripts = () => { throw new Error("Imports are disabled in the SAMURA sandbox."); };
self.onmessage = async (event) => {
  try {
    const fn = new Function("console", "fetch", "XMLHttpRequest", "WebSocket", "importScripts", '"use strict"; return (async () => {\\n' + event.data + '\\n})()');
    const result = await fn(console, fetch, XMLHttpRequest, WebSocket, importScripts);
    if (result !== undefined) logs.push(fmt(result));
    self.postMessage({ ok: true, logs });
  } catch (error) {
    logs.push("ERROR " + (error && error.message ? error.message : String(error)));
    self.postMessage({ ok: false, logs });
  }
};
`;

export default function TerminalPage() {
  const [code, setCode] = useState("// SAMURA sandbox: JavaScript only, no network, 5 second limit.\nconst prices = [120, 45, 300];\nconsole.log('total', prices.reduce((a, b) => a + b, 0));\nreturn prices.map(p => p * 1.1);");
  const [lines, setLines] = useState<Line[]>([
    { kind: "sys", text: "SAMURA Terminal. Run JavaScript in an isolated browser sandbox, explore SAMURA APIs read only, and jump to GitHub, Vercel, MCP and files. Writes, deploys and spending always stop for your approval." },
  ]);
  const [running, setRunning] = useState(false);
  const [apiRoute, setApiRoute] = useState<string>(API_ROUTES[0]);
  const workerRef = useRef<Worker | null>(null);
  const timerRef = useRef<number | null>(null);
  const [exploring, setExploring] = useState(false);

  function push(line: Line) {
    setLines((current) => [...current.slice(-120), line]);
  }

  function stop() {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    workerRef.current?.terminate();
    workerRef.current = null;
    setRunning(false);
    push({ kind: "sys", text: "Stopped." });
  }

  function run(event: FormEvent) {
    event.preventDefault();
    if (running || !code.trim()) return;
    push({ kind: "in", text: code });
    setRunning(true);
    const url = URL.createObjectURL(new Blob([SANDBOX_SOURCE], { type: "text/javascript" }));
    const worker = new Worker(url);
    workerRef.current = worker;
    const timer = window.setTimeout(() => { timerRef.current = null;
      worker.terminate();
      URL.revokeObjectURL(url);
      workerRef.current = null;
      setRunning(false);
      push({ kind: "err", text: "Timed out after 5 seconds. The sandbox worker was terminated." });
    }, 5000);
    timerRef.current = timer;
    worker.onmessage = (message: MessageEvent<{ ok: boolean; logs: string[] }>) => {
      window.clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      workerRef.current = null;
      setRunning(false);
      for (const log of message.data.logs) push({ kind: log.startsWith("ERROR") ? "err" : "out", text: log });
      if (!message.data.logs.length) push({ kind: "out", text: "(no output)" });
    };
    worker.onerror = () => {
      window.clearTimeout(timer);
      worker.terminate();
      URL.revokeObjectURL(url);
      workerRef.current = null;
      setRunning(false);
      push({ kind: "err", text: "Sandbox worker failed to start." });
    };
    worker.postMessage(code);
  }

  async function exploreApi() {
    if (exploring) return;
    setExploring(true);
    push({ kind: "in", text: "GET " + apiRoute });
    try {
      const response = await fetch(apiRoute, { cache: "no-store" });
      const text = (await response.text()).slice(0, 4000);
      push({ kind: response.ok ? "out" : "err", text: response.status + " " + text });
    } catch {
      push({ kind: "err", text: "Request failed. Sign in and try again." });
    } finally { setExploring(false); }
  }

  return (
    <main className="samura-studio-shell min-h-dvh bg-[#080b12] px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link href="/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft size={16} /> Back to Studio</Link>
        <header className="mb-8 mt-8">
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl border border-teal-300/20 bg-teal-300/10 text-teal-200"><Terminal size={21} /></div>
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-teal-200">SAMURA Terminal</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-5xl">Run code. Inspect APIs. Stay in control.</h1>
          <p className="mt-4 flex max-w-2xl items-start gap-2 text-sm leading-7 text-slate-400">
            <ShieldCheck size={16} className="mt-1 shrink-0 text-teal-200" />
            The sandbox runs JavaScript in an isolated worker with no network and a 5 second limit. It cannot touch your account, files or secrets. GitHub publishing, Vercel changes, MCP writes and spending always need your explicit approval in their own flows.
          </p>
        </header>

        <form onSubmit={run} className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 sm:p-4">
          <label htmlFor="terminal-code" className="mb-2 block text-xs font-semibold text-slate-300">JavaScript sandbox</label>
          <textarea id="terminal-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={20000} rows={7} spellCheck={false} className="w-full resize-y rounded-xl border border-white/10 bg-[#05080f] px-4 py-3 font-mono text-[13px] leading-6 text-emerald-100 outline-none focus:border-teal-200/40" />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">{code.trim() ? "Ready. Runs in your browser sandbox." : "Write some JavaScript first."}</span><button type="submit" disabled={running || !code.trim()} className="inline-flex items-center gap-2 rounded-xl bg-teal-200 px-4 py-2.5 text-xs font-bold text-[#07120e] hover:bg-white disabled:opacity-40">
              {running ? <LoaderCircle size={15} className="animate-spin" /> : <Play size={15} />} {running ? "Running" : "Run in sandbox"}
            </button>
            {running && (
              <button type="button" onClick={stop} className="inline-flex items-center gap-2 rounded-xl border border-white/15 px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-white/[0.05]">
                <Square size={14} /> Stop
              </button>
            )}
            <span className="text-[11px] text-slate-500">console.log and return values print below. fetch is disabled by design.</span>
          </div>
        </form>

        <section aria-label="Terminal output" className="mt-5 max-h-[420px] overflow-y-auto rounded-2xl border border-white/10 bg-[#05080f] p-4 font-mono text-[12.5px] leading-6">
          {lines.map((line, index) => (
            <pre key={index} className={"whitespace-pre-wrap break-words " + (line.kind === "in" ? "text-slate-500" : line.kind === "err" ? "text-amber-200" : line.kind === "sys" ? "text-teal-200" : "text-emerald-100")}>
              {line.kind === "in" ? "$ " : ""}{line.text}
            </pre>
          ))}
        </section>

        <section aria-label="API explorer" className="mt-5 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <h2 className="text-sm font-bold text-slate-100">SAMURA API explorer, read only</h2>
          <p className="mt-1 text-xs leading-5 text-slate-400">GET requests against your signed in account. No writes from here.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <label className="sr-only" htmlFor="api-route">API route</label>
            <select id="api-route" value={apiRoute} onChange={(e) => setApiRoute(e.target.value)} className="min-h-[44px] rounded-xl border border-white/10 bg-[#0b0f18] px-3 font-mono text-xs text-slate-100">
              {API_ROUTES.map((route) => <option key={route} value={route}>{route}</option>)}
            </select>
            <button type="button" onClick={() => void exploreApi()} className="rounded-xl bg-teal-200 px-4 py-2.5 text-xs font-bold text-[#07120e] hover:bg-white">Send GET</button>
          </div>
        </section>

        <section aria-label="Developer tools" className="mt-5 grid gap-3 sm:grid-cols-2">
          {DEV_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <Link key={tool.label} href={tool.href} className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 transition hover:border-teal-300/30 hover:bg-white/[0.04]">
                <span className="flex items-center gap-2 text-sm font-semibold text-slate-100"><Icon size={16} className="text-teal-200" /> {tool.label}</span>
                <span className="mt-1.5 block text-xs leading-5 text-slate-400">{tool.note}</span>
              </Link>
            );
          })}
        </section>
      </div>
    </main>
  );
}
