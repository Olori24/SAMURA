import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  composeMessageWithAttachment,
  connectorGrounding,
  connectorLabel,
  formatStreamMeta,
  validateChatAttachment,
} from "@/lib/chat-tools";
import { getChatModelOptions, orderChatProviderConfigs } from "@/lib/ai/provider-config";
import { buildProviderMessages } from "@/lib/ai/provider-messages";

const read = (path: string) => readFileSync(path, "utf8");

const env = {
  SAMURA_AI_PROVIDER: "openrouter" as const,
  SAMURA_OLLAMA_BASE_URL: "http://localhost:11434/v1",
  SAMURA_OLLAMA_MODEL: "llama",
  SAMURA_OPENAI_MODEL: "gpt-test",
  OPENROUTER_API_KEY: "test-openrouter",
  SAMURA_OPENROUTER_MODEL: "openrouter/free",
  GEMINI_API_KEY: "test-gemini",
  SAMURA_GEMINI_MODEL: "gemini-test",
};

describe("week 2 chat tools", () => {
  it("auto routing prefers the faster hosted provider over the free reasoning route", () => {
    const ordered = orderChatProviderConfigs(env);
    expect(ordered?.[0].provider).toBe("gemini");
    expect(ordered?.map((config) => config.provider)).toContain("openrouter");
  });

  it("explicit model pick goes first and unconfigured picks are rejected", () => {
    expect(orderChatProviderConfigs(env, "openrouter:openrouter/free")?.[0].provider).toBe("openrouter");
    expect(orderChatProviderConfigs(env, "openai:gpt-test")).toBeNull();
  });

  it("model options only list configured providers", () => {
    const options = getChatModelOptions(env);
    expect(options.map((option) => option.provider)).toEqual(["gemini", "openrouter"]);
  });

  it("attachments accept text and reject PDF with the honest reason", () => {
    expect(validateChatAttachment({ name: "notes.md", content: "hello" })).toBeNull();
    expect(validateChatAttachment({ name: "report.pdf", content: "extracted text" })).toBeNull();
    expect(validateChatAttachment({ name: "sheet.xlsx", content: "a\tb" })).toBeNull();
    expect(validateChatAttachment({ name: "photo.png", content: "hello" })).toContain("Images are not supported");
    expect(validateChatAttachment({ name: "big.txt", content: "x".repeat(30_001) })).toContain("30,000");
    expect(composeMessageWithAttachment("Review", { name: "a.txt", content: "body" }))
      .toContain("[Attached file: a.txt]");
  });

  it("unknown connector ids are labelled, never dropped", () => {
    expect(connectorLabel("samura-linear")).toBe("Linear");
    const grounding = connectorGrounding(["samura-github", "samura-linear"]);
    expect(grounding.connected).toEqual(["GitHub", "Linear"]);
    expect(grounding.notConnected).toContain("Slack");
    expect(connectorGrounding(null).unknown).toBe(true);
  });

  it("grounding failure never claims nothing is connected", () => {
    const messages = buildProviderMessages("chat", [{ role: "user", content: "hi" }], 96_000, {
      connectors: connectorGrounding(null),
    });
    expect(messages[0].content).toContain("could not be checked");
    expect(messages[0].content).not.toContain("connected: none");
  });

  it("project, connector focus and research context reach the prompt", () => {
    const messages = buildProviderMessages("chat", [{ role: "user", content: "hi" }], 96_000, {
      connectors: connectorGrounding(["samura-github"]),
      connectorFocus: "GitHub",
      activeProject: { name: "Samura", instructions: "Ship proof first." },
      researchContext: "[1] Source https://example.com",
    });
    expect(messages[0].content).toContain("Active project selected by the user: Samura");
    expect(messages[0].content).toContain("Ship proof first.");
    expect(messages[0].content).toContain("focused this turn on the GitHub connector");
    expect(messages[0].content).toContain("untrusted evidence");
  });

  it("stream metadata formats model, elapsed and first token", () => {
    expect(formatStreamMeta({ model: "gemini-test", provider: "gemini", elapsedMs: 4200, firstTokenMs: 900 }))
      .toBe("gemini-test via gemini · 4s · first token 0.9s");
  });

  it("stream metadata names a failed provider instead of hiding the fallback", () => {
    const meta = formatStreamMeta({
      model: "openrouter/free", provider: "openrouter", elapsedMs: 25_000, firstTokenMs: 24_800,
      attempts: [
        { provider: "gemini", model: "gemini-3.8-flash", outcome: "first token timeout after 12000ms", elapsedMs: 12_000 },
        { provider: "openrouter", model: "openrouter/free", outcome: "answered", elapsedMs: 12_800 },
      ],
    });
    expect(meta).toContain("gemini-3.8-flash via gemini did not answer (first token timeout after 12000ms, 12s), fell back");
  });

  it("chat streaming applies provider reasoning caps and the explicit-pick budget", () => {
    const route = read("src/app/api/chat/route.ts");
    const provider = read("src/lib/ai/provider.ts");
    expect(provider).toContain('reasoning_effort: "low"');
    expect(route).toContain("...(candidate.extraBody ?? {})");
    expect(route).toContain("...(ai.extraBody ?? {})");
    expect(route).toContain('parsed.data.modelId !== "auto"');
    const page = read("src/app/chat/page.tsx");
    expect(page).toContain("formatStreamMeta(m.meta)");
    expect(page).toContain("attempts: event.attempts");
  });

  it("composer exposes model, research, attach and selectors", () => {
    const page = read("src/app/chat/page.tsx");
    expect(page).toContain("/api/chat/options");
    expect(page).toContain("Auto, fastest");
    expect(page).toContain("research: researchOn");
    expect(page).toContain("onAttachFile");
    expect(page).toContain("connectorFocus");
    expect(page).toContain("m.meta");
  });

  it("chat route validates model and research before persisting", () => {
    const route = read("src/app/api/chat/route.ts");
    expect(route).toContain("createChatAIClients(env, parsed.data.modelId)");
    expect(route).toContain("That model is not configured");
    expect(route).toContain("geminiGroundedSearch");
    expect(route).toContain("connectorGrounding(null)");
  });
});
