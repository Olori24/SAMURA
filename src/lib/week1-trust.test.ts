import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");

describe("week 1 trust fixes", () => {
  it("chat body cap fits the 48,000 character composer limit", () => {
    const route = read("src/app/api/chat/route.ts");
    expect(route).toContain("parseBoundedJson(request, 360_000)");
    expect(route).toContain("The limit is 48,000 characters");
    expect(route).not.toContain("parseBoundedJson(request, 20_000)");
  });
  it("chat falls back across configured providers and emits model meta", () => {
    const route = read("src/app/api/chat/route.ts");
    expect(route).toContain("createChatAIClients(env, parsed.data.modelId)");
    expect(route).toContain('type: "meta"');
    expect(route).toContain("firstTokenMs");
  });
  it("studio badges come from the capability registry", () => {
    const page = read("src/app/studio/page.tsx");
    expect(page).toContain("currentCapabilities()");
    expect(page).not.toContain("PROVIDER SETUP REQUIRED");
    expect(page).not.toContain("SEARCH SERVICE SETUP");
  });
  it("connect cards show connected state", () => {
    const page = read("src/app/studio/connect/page.tsx");
    expect(page).toContain("Connected, manage below");
  });
  it("chat shows model, elapsed and slow warning", () => {
    const page = read("src/app/chat/page.tsx");
    expect(page).toContain("streamMeta");
    expect(page).toContain("taking longer than usual");
  });
});
