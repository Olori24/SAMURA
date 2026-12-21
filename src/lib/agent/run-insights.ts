import { extractCodeFiles } from "@/lib/ai/complete-output";

/**
 * Read only run insights derived from data already stored with a run.
 * No new table, no private config, owner scope stays with the caller
 * that loaded the run.
 */
export type InsightCheckpoint = { state: string; at: string; detail: string };
export type InsightHandoff = { role: string; tool: string; ok: boolean; detail: string };
export type InsightEvidence = { finalUrl: string; title: string; status: number; fetchedAt: string };
export type InsightSource = { title: string; url: string };

export type RoleMetric = {
  role: string;
  total: number;
  succeeded: number;
  failed: number;
  tools: string[];
};

export type WorkforceMetrics = {
  roles: RoleMetric[];
  totalHandoffs: number;
  succeeded: number;
  failed: number;
  evidenceCount: number;
  checkpointCount: number;
  durationSeconds: number | null;
  successRatePercent: number | null;
};

export function workforceMetrics(input: {
  checkpoints?: InsightCheckpoint[] | null;
  handoffs?: InsightHandoff[] | null;
  browserEvidence?: InsightEvidence[] | null;
}): WorkforceMetrics {
  const handoffs = input.handoffs ?? [];
  const checkpoints = input.checkpoints ?? [];
  const byRole = new Map<string, RoleMetric>();
  for (const handoff of handoffs) {
    const metric = byRole.get(handoff.role) ?? {
      role: handoff.role, total: 0, succeeded: 0, failed: 0, tools: [],
    };
    metric.total += 1;
    if (handoff.ok) metric.succeeded += 1; else metric.failed += 1;
    if (!metric.tools.includes(handoff.tool)) metric.tools.push(handoff.tool);
    byRole.set(handoff.role, metric);
  }
  const times = checkpoints
    .map((checkpoint) => Date.parse(checkpoint.at))
    .filter((time) => Number.isFinite(time))
    .sort((a, b) => a - b);
  const succeeded = handoffs.filter((handoff) => handoff.ok).length;
  return {
    roles: [...byRole.values()].sort((a, b) => a.role.localeCompare(b.role)),
    totalHandoffs: handoffs.length,
    succeeded,
    failed: handoffs.length - succeeded,
    evidenceCount: input.browserEvidence?.length ?? 0,
    checkpointCount: checkpoints.length,
    durationSeconds: times.length > 1
      ? Math.max(0, Math.round((times[times.length - 1] - times[0]) / 1000))
      : null,
    successRatePercent: handoffs.length
      ? Math.round((succeeded / handoffs.length) * 100)
      : null,
  };
}

export type RunArtifact = {
  kind: "file" | "incomplete_file" | "source" | "browser_evidence";
  label: string;
  detail: string;
  href?: string;
};

/** Shared artifact list for one run workspace: files, sources, evidence. */
export function runArtifacts(input: {
  answer?: string | null;
  sources?: InsightSource[] | null;
  browserEvidence?: InsightEvidence[] | null;
}): RunArtifact[] {
  const artifacts: RunArtifact[] = [];
  if (input.answer) {
    for (const file of extractCodeFiles(input.answer)) {
      artifacts.push({
        kind: file.complete ? "file" : "incomplete_file",
        label: file.path,
        detail: file.complete
          ? file.language + ", " + file.content.length + " characters, complete"
          : file.language + ", incomplete fragment, not runnable",
      });
    }
  }
  const seen = new Set<string>();
  for (const source of input.sources ?? []) {
    if (!source.url || seen.has(source.url)) continue;
    seen.add(source.url);
    artifacts.push({ kind: "source", label: source.title || source.url, detail: "Cited source", href: source.url });
  }
  for (const evidence of input.browserEvidence ?? []) {
    if (!evidence.finalUrl || seen.has(evidence.finalUrl)) continue;
    seen.add(evidence.finalUrl);
    artifacts.push({
      kind: "browser_evidence",
      label: evidence.title || evidence.finalUrl,
      detail: "Guarded page read, status " + evidence.status + ", fetched " + evidence.fetchedAt,
      href: evidence.finalUrl,
    });
  }
  return artifacts;
}
