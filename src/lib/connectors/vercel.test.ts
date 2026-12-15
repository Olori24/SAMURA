import { describe, expect, it } from "vitest";
import { isPlausibleVercelToken, mapVercelProjects } from "./vercel";
describe("vercel connector helpers", () => {
  it("validates token shape without accepting whitespace", () => {
    expect(isPlausibleVercelToken("a".repeat(24))).toBe(true);
    expect(isPlausibleVercelToken("short")).toBe(false);
    expect(isPlausibleVercelToken("has space in token value here")).toBe(false);
  });
  it("maps projects defensively", () => {
    expect(mapVercelProjects({ projects: [{ id: "1", name: "app", framework: "nextjs", updatedAt: 5 }, { bad: true }] }))
      .toEqual([{ id: "1", name: "app", framework: "nextjs", updatedAt: 5 }]);
    expect(mapVercelProjects(null)).toEqual([]);
  });
});
