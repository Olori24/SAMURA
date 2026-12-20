// One loader family for SAMURA: skeleton matching final layout for content,
// dot pulse plus honest words for AI thinking, button state for short saves.
// Decorative shapes are aria-hidden; status text carries the meaning.
export function ChatSkeleton() {
  return (
    <main aria-busy="true" className="samura-workspace min-h-dvh px-4 py-10 text-white">
      <p role="status" className="sr-only">Loading your SAMURA workspace</p>
      <div aria-hidden="true" className="mx-auto max-w-3xl space-y-8">
        <div className="samura-skeleton h-9 w-56" />
        <div className="space-y-3"><div className="samura-skeleton h-4 w-11/12" /><div className="samura-skeleton h-4 w-8/12" /><div className="samura-skeleton h-4 w-6/12" /></div>
        <div className="ml-auto space-y-3"><div className="samura-skeleton ml-auto h-4 w-7/12" /><div className="samura-skeleton ml-auto h-4 w-5/12" /></div>
        <div className="samura-skeleton h-24 w-full rounded-3xl" />
      </div>
    </main>
  );
}

export function WorkspaceSkeleton() {
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">Checking your session and loading your workspace</p>
      <div aria-hidden="true" className="grid gap-4 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <section key={i} className="rounded-3xl border border-white/10 bg-white/[0.035] p-6">
            <div className="mb-4 flex items-center gap-3"><div className="samura-skeleton h-10 w-10 rounded-2xl" /><div className="samura-skeleton h-5 w-36" /></div>
            <div className="space-y-3"><div className="samura-skeleton h-4 w-full" /><div className="samura-skeleton h-4 w-9/12" /><div className="samura-skeleton h-11 w-full rounded-xl" /></div>
          </section>
        ))}
      </div>
    </div>
  );
}

export function ThinkingDots() {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-sm text-slate-400">
      <span aria-hidden="true" className="samura-thinking"><span /><span /><span /></span>
      Thinking…
    </span>
  );
}
