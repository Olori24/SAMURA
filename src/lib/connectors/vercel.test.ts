import { describe, expect, it } from "vitest";
import {
  encodeVercelIntegrationMetadata, isValidVercelIntegrationSlug, mapVercelDeployments,
  mapVercelProjects, mapVercelTeam, parseVercelIntegrationMetadata,
  safeVercelNextUrl, vercelIntegrationInstallUrl,
} from "./vercel";

describe("vercel connector helpers", () => {
  it("maps projects defensively", () => {
    expect(mapVercelProjects({ projects: [{ id: "1", name: "app", framework: "nextjs", updatedAt: 5 }, { bad: true }] }))
      .toEqual([{ id: "1", name: "app", framework: "nextjs", updatedAt: 5 }]);
    expect(mapVercelProjects(null)).toEqual([]);
  });
  it("maps deployments defensively", () => {
    expect(mapVercelDeployments({ deployments: [
      { uid: "dpl_1", name: "app", url: "app.vercel.app", state: "READY", target: "production", created: 7, projectId: "prj_1" },
      { id: "dpl_2", readyState: "BUILDING", createdAt: 8 },
      { bad: true },
    ] })).toEqual([
      { id: "dpl_1", name: "app", url: "app.vercel.app", state: "READY", target: "production", createdAt: 7, projectId: "prj_1" },
      { id: "dpl_2", name: null, url: null, state: "BUILDING", target: null, createdAt: 8, projectId: null },
    ]);
    expect(mapVercelDeployments(null)).toEqual([]);
  });
  it("maps teams defensively", () => {
    expect(mapVercelTeam({ id: "team_1", slug: "acme", name: "Acme" }))
      .toEqual({ id: "team_1", slug: "acme", name: "Acme" });
    expect(mapVercelTeam({ team: { id: "team_2" } })).toEqual({ id: "team_2", slug: null, name: null });
    expect(mapVercelTeam(null)).toBeNull();
  });
  it("validates integration slugs and builds the install URL", () => {
    expect(isValidVercelIntegrationSlug("samura-ai")).toBe(true);
    expect(isValidVercelIntegrationSlug("Samura AI")).toBe(false);
    expect(isValidVercelIntegrationSlug("../evil")).toBe(false);
    expect(isValidVercelIntegrationSlug("")).toBe(false);
    expect(isValidVercelIntegrationSlug(undefined)).toBe(false);
    const url = new URL(vercelIntegrationInstallUrl("samura-ai", "state-abc"));
    expect(url.origin + url.pathname).toBe("https://vercel.com/integrations/samura-ai/new");
    expect(url.searchParams.get("state")).toBe("state-abc");
  });
  it("only honours https vercel.com next URLs", () => {
    expect(safeVercelNextUrl("https://vercel.com/acme/~/integrations/icfg_1/installed"))
      .toBe("https://vercel.com/acme/~/integrations/icfg_1/installed");
    expect(safeVercelNextUrl("https://evil.example/phish")).toBeNull();
    expect(safeVercelNextUrl("http://vercel.com/x")).toBeNull();
    expect(safeVercelNextUrl("https://vercel.com.evil.example/x")).toBeNull();
    expect(safeVercelNextUrl(null)).toBeNull();
    expect(safeVercelNextUrl("not a url")).toBeNull();
  });
  it("round-trips integration metadata and rejects sign-in scopes", () => {
    const encoded = encodeVercelIntegrationMetadata({ installationId: "icfg_1", teamId: "team_1", userId: "user_1" });
    expect(parseVercelIntegrationMetadata(encoded))
      .toEqual({ kind: "integration", installationId: "icfg_1", teamId: "team_1", userId: "user_1" });
    expect(parseVercelIntegrationMetadata("openid email profile offline_access")).toBeNull();
    expect(parseVercelIntegrationMetadata("{broken")).toBeNull();
    expect(parseVercelIntegrationMetadata(null)).toBeNull();
  });
});
