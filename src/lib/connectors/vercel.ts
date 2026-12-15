export const VERCEL_PROVIDER_ID = "samura-vercel";
export function isPlausibleVercelToken(token: unknown): token is string {
  return typeof token === "string" && token.trim().length >= 20 && token.trim().length <= 512 && !/\s/.test(token.trim());
}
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
