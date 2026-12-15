export type VercelProject = { id: string; name: string; framework: string | null; updatedAt: number | null };
export function mapVercelProjects(payload: unknown): VercelProject[] {
  const projects = (payload as { projects?: unknown })?.projects;
  if (!Array.isArray(projects)) return [];
  return projects.slice(0, 50).flatMap((p) => {
    const r = p as Record<string, unknown>;
    if (typeof r.id !== "string" || typeof r.name !== "string") return [];
    return [{ id: r.id, name: r.name, framework: typeof r.framework === "string" ? r.framework : null, updatedAt: typeof r.updatedAt === "number" ? r.updatedAt : null }];
  });
}

export type VercelDeployment = {
  id: string; name: string | null; url: string | null; state: string | null;
  target: string | null; createdAt: number | null; projectId: string | null;
};
export function mapVercelDeployments(payload: unknown): VercelDeployment[] {
  const deployments = (payload as { deployments?: unknown })?.deployments;
  if (!Array.isArray(deployments)) return [];
  return deployments.slice(0, 20).flatMap((d) => {
    const r = d as Record<string, unknown>;
    const id = typeof r.uid === "string" ? r.uid : typeof r.id === "string" ? r.id : null;
    if (!id) return [];
    const created = typeof r.created === "number" ? r.created
      : typeof r.createdAt === "number" ? r.createdAt : null;
    return [{
      id,
      name: typeof r.name === "string" ? r.name : null,
      url: typeof r.url === "string" ? r.url : null,
      state: typeof r.state === "string" ? r.state
        : typeof r.readyState === "string" ? r.readyState : null,
      target: typeof r.target === "string" ? r.target : null,
      createdAt: created,
      projectId: typeof r.projectId === "string" ? r.projectId : null,
    }];
  });
}

export type VercelTeam = { id: string; slug: string | null; name: string | null };
export function mapVercelTeam(payload: unknown): VercelTeam | null {
  const t = (payload as { team?: unknown })?.team ?? payload;
  if (!t || typeof t !== "object") return null;
  const r = t as Record<string, unknown>;
  if (typeof r.id !== "string") return null;
  return {
    id: r.id,
    slug: typeof r.slug === "string" ? r.slug : null,
    name: typeof r.name === "string" ? r.name : null,
  };
}

/** Integrations Console slugs are lowercase URL segments. */
export function isValidVercelIntegrationSlug(slug: string | undefined | null): slug is string {
  return Boolean(slug && /^[a-z0-9](?:[a-z0-9-]{0,62}[a-z0-9])?$/.test(slug));
}

/**
 * Installation entry point for a connectable-account integration created in
 * the Vercel Integrations Console. API scopes (Project/Deployment/Team/User
 * Read) are configured in the Console, not sent as an OAuth scope string.
 * Vercel returns `state` to the Redirect URL alongside code,
 * configurationId, teamId (team installs only) and next.
 */
export function vercelIntegrationInstallUrl(slug: string, state: string) {
  return "https://vercel.com/integrations/" + slug + "/new?"
    + new URLSearchParams({ state }).toString();
}

/**
 * After exchanging the code SAMURA must send the browser to Vercel's `next`
 * URL or the installation is cancelled and the token invalidated. Only
 * https URLs on vercel.com are honoured, so `next` cannot become an open
 * redirect.
 */
export function safeVercelNextUrl(next: string | null | undefined): string | null {
  if (!next) return null;
  try {
    const url = new URL(next);
    return url.protocol === "https:" && url.hostname === "vercel.com" ? url.toString() : null;
  } catch { return null; }
}

/**
 * Installation metadata persisted in the accounts.scope column (no schema
 * change): distinguishes long-lived integration tokens from Sign in with
 * Vercel tokens and records which team/user the installation belongs to.
 */
export type VercelIntegrationMetadata = {
  kind: "integration"; installationId: string; teamId: string | null; userId: string | null;
};
export function encodeVercelIntegrationMetadata(m: Omit<VercelIntegrationMetadata, "kind">) {
  return JSON.stringify({ kind: "integration", ...m });
}
export function parseVercelIntegrationMetadata(scope: string | null | undefined): VercelIntegrationMetadata | null {
  if (!scope?.startsWith("{")) return null;
  try {
    const m = JSON.parse(scope) as Partial<VercelIntegrationMetadata>;
    if (m.kind !== "integration" || typeof m.installationId !== "string") return null;
    return {
      kind: "integration", installationId: m.installationId,
      teamId: typeof m.teamId === "string" ? m.teamId : null,
      userId: typeof m.userId === "string" ? m.userId : null,
    };
  } catch { return null; }
}
