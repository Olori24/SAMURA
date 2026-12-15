import { describe, expect, it } from "vitest";
import { mapVercelProjects } from "./vercel";
describe("vercel connector helpers", () => {
  it("maps projects defensively", () => {
    expect(mapVercelProjects({ projects: [{ id: "1", name: "app", framework: "nextjs", updatedAt: 5 }, { bad: true }] }))
      .toEqual([{ id: "1", name: "app", framework: "nextjs", updatedAt: 5 }]);
    expect(mapVercelProjects(null)).toEqual([]);
  });
});
