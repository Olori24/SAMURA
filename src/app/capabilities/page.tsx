import Link from "next/link";
import { ArrowLeft, CheckCircle2, Clock3, Wrench } from "lucide-react";
import { currentCapabilities } from "@/lib/ai/capability-status";
import type { CapabilityStatus } from "@/lib/ai/capability-registry";

export const dynamic = "force-dynamic";

const statusCopy: Record<CapabilityStatus, { label: string; tone: string }> = {
  available: { label: "Live", tone: "border-teal-300/25 bg-teal-300/10 text-teal-200" },
  needs_configuration: { label: "Setup required", tone: "border-amber-300/25 bg-amber-300/10 text-amber-200" },
  planned: { label: "Planned", tone: "border-white/15 bg-white/[0.04] text-slate-300" },
};

export default function PublicCapabilitiesPage() {
  let capabilities: ReturnType<typeof currentCapabilities> = [];
  let unavailable = false;
  try {
    capabilities = currentCapabilities();
  } catch {
    unavailable = true;
  }
  const live = capabilities.filter((item) => item.status === "available").length;
  return (
    <main className="min-h-dvh bg-[#080b12] px-4 py-8 text-white sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft size={16} /> Back to SAMURA
        </Link>
        <header className="mb-8 mt-6">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-teal-200">SAMURA capability status</p>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-5xl">What is live. What is not. Plainly.</h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-slate-400">
            {unavailable
              ? "Capability status is temporarily unavailable."
              : live + " of " + capabilities.length + " capabilities are currently live. Setup required means the code exists and needs configuration. Planned means not built yet. This page shows state only, never private configuration."}
          </p>
        </header>
        {!unavailable && (
          <div className="grid gap-3 sm:grid-cols-2">
            {capabilities.map((capability) => {
              const status = statusCopy[capability.status];
              const Icon = capability.status === "available" ? CheckCircle2 : capability.status === "planned" ? Clock3 : Wrench;
              return (
                <article key={capability.id} className="rounded-2xl border border-white/10 bg-white/[0.025] p-5">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-base font-semibold">{capability.name}</h2>
                    <span className={"inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold " + status.tone}>
                      <Icon size={12} /> {status.label}
                    </span>
                  </div>
                  <p className="mt-3 text-sm leading-6 text-slate-400">{capability.description}</p>
                  {capability.requirement && (
                    <p className="mt-3 border-t border-white/[0.07] pt-3 text-xs leading-5 text-slate-500">
                      Next step: {capability.requirement}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
