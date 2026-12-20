"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, LoaderCircle, ShieldCheck, Sparkles } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { captureProductEvent } from "@/lib/product-analytics";

type Repo = {
  id: number; name: string; fullName: string; url: string; description: string | null;
  defaultBranch: string; isPrivate: boolean; permissions: { read: boolean; write: boolean; admin: boolean }; requiresReauthorizationForWrite: boolean;
};
type GitHubAccount = { login: string; name: string | null; avatarUrl: string; profileUrl: string };
type Branch = { name: string; sha: string };
type RecentCommit = { sha: string; shortSha: string; message: string; author: string; date: string | null; url: string };
type Change = { path: string; operation: "add" | "modify"; content: string; originalContent?: string | null };
type Patch = {
  title: string; body: string; plan: string[]; risks: string[]; tests: string[];
  changes: Change[]; repository: string; baseBranch: string; baseCommit: string; provider: string; model: string;
  validated: boolean; published: boolean; note: string;
};
type PublishResult = {
  verified: boolean; branch: string; baseBranch: string; commitSha: string; commitUrl: string;
  pullRequestUrl: string; pullRequestNumber: number; changedFiles: string[]; message: string;
};

export default function GitHubEngineeringPage() {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const [repos, setRepos] = useState<Repo[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [recentCommits, setRecentCommits] = useState<RecentCommit[]>([]);
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [repoInspectError, setRepoInspectError] = useState("");
  const [githubAccount, setGithubAccount] = useState<GitHubAccount | null>(null);
  const [repository, setRepository] = useState("");
  const [baseBranch, setBaseBranch] = useState("");
  const [task, setTask] = useState("");
  const [patch, setPatch] = useState<Patch | null>(null);
  const [approved, setApproved] = useState(false);
  const [publishKey, setPublishKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<PublishResult | null>(null);

  useEffect(() => {
    if (isPending) return;
    if (!session?.user) { router.replace("/login"); return; }
    let active = true;
    fetch("/api/connectors/github/repos", { cache: "no-store" })
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? "Could not load GitHub repositories.");
        if (!active) return;
        const list: Repo[] = data.repositories ?? [];
        setGithubAccount(data.account ?? null);
        setRepos(list);
        const first = list.find(repo => repo.permissions?.write) ?? list.find(repo => repo.permissions?.read);
        if (first) { setLoadingBranches(true); setRepository(first.fullName); setBaseBranch(first.defaultBranch); }
      })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : "Could not load GitHub repositories."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isPending, session?.user, router]);

  useEffect(() => {
    if (isPending || !session?.user?.id || !repository) return;
    let active = true;
    fetch("/api/connectors/github/branches", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ repository }),
    }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load repository branches.");
      if (!active) return;
      setRepoInspectError("");
      setBranches(data.branches ?? []);
      setRecentCommits(data.recentCommits ?? []);
      setBaseBranch((current: string) => data.branches?.some((branch: Branch) => branch.name === current) ? current : (data.defaultBranch ?? ""));
    }).catch(e => {
      if (active) setRepoInspectError(e instanceof Error ? e.message : "Could not load repository branches.");
    }).finally(() => { if (active) setLoadingBranches(false); });
    return () => { active = false; };
  }, [repository, isPending, session?.user?.id]);

  const selectableRepos = useMemo(() => repos.filter(repo => repo.permissions?.read), [repos]);
  const writableRepos = useMemo(() => repos.filter(repo => repo.permissions?.write), [repos]);
  const selectedRepo = repos.find(repo => repo.fullName === repository);

  async function generate() {
    setGenerating(true); setError(""); setPatch(null); setResult(null); setApproved(false); setPublishKey("");
    try {
      const response = await fetch("/api/connectors/github/engine", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repository, baseBranch, task }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not generate a patch.");
      setPatch(data as Patch);
      captureProductEvent("github_patch_generated", { changed_file_count: data.changes?.length ?? 0 });
      setPublishKey(crypto.randomUUID());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate a patch.");
    } finally { setGenerating(false); }
  }

  function editChange(index: number, content: string) {
    setPatch(current => current ? {
      ...current,
      changes: current.changes.map((change, i) => i === index ? { ...change, content } : change),
    } : current);
    setApproved(false);
    setPublishKey(crypto.randomUUID());
    setResult(null);
  }

  async function publish() {
    if (!patch || !approved) return;
    setPublishing(true); setError(""); setResult(null);
    try {
      const response = await fetch("/api/connectors/github/publish", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repository: patch.repository, baseBranch: patch.baseBranch, expectedBaseCommit: patch.baseCommit, title: patch.title, body: patch.body,
          approved: true, idempotencyKey: publishKey,
          changes: patch.changes.map(({ path, operation, content }) => ({ path, operation, content })),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "GitHub publishing failed.");
      setResult(data as PublishResult);
      captureProductEvent("github_patch_published", { changed_file_count: data.changedFiles?.length ?? 0 });
      setApproved(false);
    } catch (e) { setError(e instanceof Error ? e.message : "GitHub publishing failed."); }
    finally { setPublishing(false); }
  }

  if (isPending || loading) return <main className="samura-studio-shell grid min-h-dvh place-items-center bg-[#080b12] text-slate-400">Loading engineering workspace…</main>;
  if (!session?.user) return null;

  return <main className="min-h-dvh bg-[#080b12] px-4 py-8 text-white sm:px-8">
    <div className="mx-auto max-w-6xl">
      <Link href="/studio" className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white"><ArrowLeft size={16}/> Back to Studio</Link>
      <header className="mb-8 mt-7">
        <div className="mb-3 grid h-11 w-11 place-items-center rounded-2xl border border-teal-300/20 bg-teal-300/10 text-teal-200"><Sparkles size={21}/></div>
        <p className="text-xs font-bold uppercase tracking-[0.22em] text-teal-200">SAMURA · Engineering</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">From repository context to a reviewed pull request.</h1>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-400">SAMURA reads bounded files from the selected GitHub branch, asks the configured AI provider for a structured patch, validates paths, and lets you edit and approve the exact content before publishing. Generated code is not executed; suggested tests are not claimed as run.</p>
      </header>

      {error && <p role="alert" className="mb-4 rounded-xl border border-amber-200/20 bg-amber-200/5 p-4 text-sm text-amber-100">{error}</p>}
      {selectedRepo?.requiresReauthorizationForWrite && <div role="status" className="mb-4 rounded-xl border border-amber-200/20 bg-amber-200/5 p-4 text-sm leading-6 text-amber-100">This GitHub connection is missing the repository scope required for publishing. Reconnect GitHub and approve the requested access. <a href="/api/connectors/github/authorize" className="ml-1 font-semibold underline">Reconnect GitHub</a></div>}

      {githubAccount && <div className="mb-4 flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.035] p-4"><img src={githubAccount.avatarUrl} alt="" className="h-10 w-10 rounded-full" /><div className="min-w-0 flex-1"><p className="text-sm font-medium">Connected as @{githubAccount.login}</p><p className="text-xs text-slate-400">{githubAccount.name ?? "GitHub account"} · repository permissions checked per request</p></div><a href={githubAccount.profileUrl} target="_blank" rel="noreferrer" className="text-xs text-teal-200 underline">View profile ↗</a></div>}
      <section className="space-y-5 rounded-3xl border border-white/10 bg-white/[0.035] p-5 sm:p-7">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm text-slate-300">Authorized GitHub repository
            <select value={repository} onChange={e => {
              const repo = repos.find(item => item.fullName === e.target.value);
              setLoadingBranches(Boolean(e.target.value)); setRepoInspectError(""); setBranches([]); setRecentCommits([]);
              setRepository(e.target.value); setBaseBranch(repo?.defaultBranch ?? "");
              setPatch(null); setApproved(false); setResult(null);
            }} className="mt-2 w-full rounded-xl border border-white/10 bg-[#111722] px-3 py-3 text-white">
              <option value="">Select repository</option>
              {selectableRepos.map(repo => <option key={repo.id} value={repo.fullName}>{repo.fullName}{repo.isPrivate ? " · private" : ""}{repo.permissions?.write ? "" : " · read-only"}</option>)}
            </select>
          </label>
          <label className="block text-sm text-slate-300">Base branch {loadingBranches ? "· loading…" : "· live GitHub branches"}
            <select value={baseBranch} onChange={e => { setBaseBranch(e.target.value); setPatch(null); setApproved(false); setResult(null); }} disabled={loadingBranches || branches.length === 0} className="mt-2 w-full rounded-xl border border-white/10 bg-[#111722] px-3 py-3 font-mono text-sm text-white">
              {baseBranch && !branches.some(branch => branch.name === baseBranch) && <option value={baseBranch}>{baseBranch}</option>}
              {branches.map(branch => <option key={branch.name} value={branch.name}>{branch.name} · {branch.sha.slice(0, 7)}</option>)}
            </select>
          </label>
        </div>
        {repoInspectError && <p role="alert" className="text-sm text-amber-100">{repoInspectError}</p>}
        {selectedRepo && <div className="rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
          <p className="font-medium">{selectedRepo.fullName}</p>
          <p className="mt-1 text-xs text-slate-400">Default branch: {selectedRepo.defaultBranch} · {selectedRepo.isPrivate ? "Private" : "Public"} repository</p>
          <p className={"mt-1 text-xs " + (selectedRepo.permissions?.write ? "text-teal-200" : "text-amber-200")}>{selectedRepo.permissions?.write ? "GitHub confirms effective write access" : "Read-only access · you can inspect and generate a patch, but publishing requires GitHub write permission"}</p>
          <a href={selectedRepo.url} target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs text-slate-300 underline">Open repository ↗</a>
        </div>}
        {selectableRepos.length === 0 && <p className="text-sm text-slate-400">No readable repositories were returned by GitHub. Use “Load authorized repositories” in Connect, or reconnect GitHub if access was revoked.</p>}
        {selectableRepos.length > 0 && writableRepos.length === 0 && <p className="text-sm text-amber-100">Your readable repositories are available for inspection and patch generation, but GitHub has not confirmed write access to any repository. Publishing stays disabled until your GitHub account has effective write permission on a selected repository.</p>}
        {recentCommits.length > 0 && <details className="rounded-xl border border-white/10 bg-black/20 p-4"><summary className="cursor-pointer text-sm font-medium">Recent commits from GitHub ({recentCommits.length})</summary><ul className="mt-3 space-y-3">{recentCommits.map(commit => <li key={commit.sha} className="border-t border-white/5 pt-3"><a href={commit.url} target="_blank" rel="noreferrer" className="font-mono text-xs text-teal-200 underline">{commit.shortSha}</a><p className="mt-1 text-xs text-slate-200">{commit.message}</p><p className="mt-1 text-[11px] text-slate-500">{commit.author}{commit.date ? " · " + new Date(commit.date).toLocaleString() : ""}</p></li>)}</ul></details>}
        <label className="block text-sm text-slate-300">Engineering task
          <textarea value={task} onChange={e => { setTask(e.target.value); setPatch(null); setApproved(false); setResult(null); }} maxLength={6000} rows={5} placeholder="Example: Add a small /api/version endpoint that returns the app version, follow the existing route conventions, and add focused tests." className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-4 text-sm leading-6 text-white"/>
        </label>
        <p className="text-xs text-slate-400">{!repository ? "Choose a repository first. " : !baseBranch.trim() ? "Choose a base branch first. " : task.trim().length < 8 ? "Describe the engineering task first, then tap generate." : "Ready to inspect and generate."}</p><button onClick={() => void generate()} disabled={generating || !repository || !baseBranch.trim() || task.trim().length < 8} className="inline-flex items-center gap-2 rounded-xl bg-teal-200 px-5 py-3 text-sm font-bold text-[#07120e] disabled:cursor-not-allowed disabled:opacity-40">
          {generating ? <LoaderCircle size={16} className="animate-spin"/> : <Sparkles size={16}/>}
          {generating ? "Inspecting repository and generating…" : "Inspect repository & generate patch"}
        </button>
        <p className="text-xs leading-5 text-slate-500">The request uses the configured server-side provider and real GitHub repository content. Repository files are treated as untrusted input. No repository code is executed.</p>
      </section>

      {patch && <section className="mt-5 space-y-5 rounded-3xl border border-teal-200/20 bg-teal-200/[0.035] p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-xs font-bold uppercase tracking-[0.18em] text-teal-200">Review required · not published</p><h2 className="mt-2 text-xl font-semibold">Proposed engineering change</h2></div>
          <span className="rounded-full border border-white/10 px-3 py-1 text-xs text-slate-400">{patch.provider} · {patch.model}</span>
        </div>
        <label className="block text-sm text-slate-300">Pull request title
          <input value={patch.title} onChange={e => { setPatch({ ...patch, title: e.target.value }); setApproved(false); setPublishKey(crypto.randomUUID()); setResult(null); }} maxLength={120} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-3 py-3 text-white"/>
        </label>
        <label className="block text-sm text-slate-300">Pull request description
          <textarea value={patch.body} onChange={e => { setPatch({ ...patch, body: e.target.value }); setApproved(false); setPublishKey(crypto.randomUUID()); setResult(null); }} maxLength={8000} rows={3} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 p-3 text-sm leading-6 text-white"/>
        </label>
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-black/20 p-4"><h3 className="text-sm font-semibold">Plan</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-slate-300">{patch.plan.map((item, i) => <li key={i}>{item}</li>)}</ul></div>
          <div className="rounded-xl border border-white/10 bg-black/20 p-4"><h3 className="text-sm font-semibold">Risks</h3>{patch.risks.length ? <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-amber-100">{patch.risks.map((item, i) => <li key={i}>{item}</li>)}</ul> : <p className="mt-2 text-xs text-slate-500">No risks listed by the model; review the patch yourself.</p>}</div>
          <div className="rounded-xl border border-white/10 bg-black/20 p-4"><h3 className="text-sm font-semibold">Suggested checks</h3><ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-5 text-slate-300">{patch.tests.map((item, i) => <li key={i}>{item}</li>)}</ul><p className="mt-2 text-[11px] text-slate-500">Not executed by this workflow.</p></div>
        </div>

        <div className="space-y-4">
          <h3 className="font-semibold">File changes ({patch.changes.length})</h3>
          {patch.changes.map((change, index) => <article key={change.path} className="overflow-hidden rounded-2xl border border-white/10 bg-black/20">
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
              <span className="break-all font-mono text-sm">{change.path}</span>
              <span className="rounded-full border border-white/10 px-2 py-1 text-[11px] text-slate-400">{change.operation}</span>
            </header>
            {change.operation === "modify" && <details className="border-b border-white/10 p-4"><summary className="cursor-pointer text-xs text-slate-400">View original file content</summary><pre className="mt-3 max-h-80 overflow-auto whitespace-pre-wrap break-words text-xs leading-5 text-slate-500">{change.originalContent ?? "Original content was not included in the inspection context."}</pre></details>}
            <label className="block p-4 text-xs text-slate-300">Proposed full file content — edit before approval
              <textarea value={change.content} onChange={e => editChange(index, e.target.value)} maxLength={150000} rows={Math.min(24, Math.max(8, change.content.split("\n").length))} spellCheck={false} className="mt-2 w-full rounded-xl border border-white/10 bg-[#070a10] p-3 font-mono text-xs leading-5 text-slate-100"/>
            </label>
          </article>)}
        </div>

        <div className="rounded-xl border border-white/10 bg-black/20 p-4 text-xs leading-5 text-slate-400">
          <p><strong className="text-slate-200">Inspected repository:</strong> {patch.repository} · base branch <code>{patch.baseBranch}</code></p>
          <p className="mt-1">{patch.note}</p>
        </div>
        <label className="flex items-start gap-3 rounded-xl border border-teal-200/20 bg-teal-200/[0.04] p-4 text-sm leading-6 text-slate-200">
          <input type="checkbox" checked={approved} onChange={e => setApproved(e.target.checked)} className="mt-1 accent-teal-200"/>
          <span>I reviewed the pull request title, description, plan, risks, and exact content of every file. I authorize SAMURA to create a new branch and a draft pull request. I understand tests have not been run.</span>
        </label>
        <p className="text-xs text-slate-400">{!approved ? "Tick the approval box above to enable publishing." : !selectedRepo?.permissions?.write ? "Publishing needs confirmed GitHub write access on this repository." : "Ready to publish a new branch and draft pull request."}</p><button onClick={() => void publish()} disabled={!approved || publishing || !publishKey || !patch.changes.length || patch.title.trim().length < 5 || !selectedRepo?.permissions?.write} className="inline-flex items-center gap-2 rounded-xl bg-teal-200 px-5 py-3 text-sm font-bold text-[#07120e] disabled:cursor-not-allowed disabled:opacity-40">
          {publishing ? <LoaderCircle size={16} className="animate-spin"/> : <ShieldCheck size={16}/>}
          {publishing ? "Publishing and verifying…" : "Approve & publish branch"}
        </button>
      </section>}

      {result && <section className="mt-5 rounded-3xl border border-teal-200/20 bg-teal-200/[0.04] p-5 sm:p-7">
        <p className="flex items-center gap-2 font-semibold text-teal-100"><CheckCircle2 size={18}/>{result.verified ? "GitHub commit verified" : "Publishing needs review"}</p>
        <p className="mt-2 text-sm text-slate-300">{result.message}</p>
        <dl className="mt-4 space-y-3 text-sm">
          <div><dt className="text-xs text-slate-500">Branch</dt><dd className="mt-1 break-all font-mono">{result.branch}</dd></div>
          <div><dt className="text-xs text-slate-500">Commit SHA</dt><dd className="mt-1 break-all font-mono">{result.commitSha}</dd></div>
          <div><dt className="text-xs text-slate-500">Verified changed files</dt><dd className="mt-1 break-all font-mono">{result.changedFiles.join(", ")}</dd></div>
        </dl>
        <div className="mt-5 flex flex-wrap gap-3"><a href={result.commitUrl} target="_blank" rel="noreferrer" className="rounded-xl border border-white/15 px-4 py-2.5 text-sm hover:bg-white/5">Inspect commit ↗</a><a href={result.pullRequestUrl} target="_blank" rel="noreferrer" className="rounded-xl bg-teal-200 px-4 py-2.5 text-sm font-bold text-[#07120e]">Open draft pull request ↗</a></div>
      </section>}
    </div>
  </main>;
}
