import { describe, expect, it } from "vitest";
import { buildProviderMessages } from "./provider-messages";

describe("buildProviderMessages", () => {
  it("uses the complete code-mode instructions in both chat and regeneration", () => {
    const messages = buildProviderMessages("code", []);
    expect(messages[0].content).toContain("complete runnable applications");
    expect(messages[0].content).toContain("relevant tests");
    expect(messages[0].content).toContain("Never claim code was run or tested unless it actually was");
  });

  it("bounds context from the newest messages while preserving chronological order", () => {
    const messages = buildProviderMessages("chat", [
      { role: "user", content: "first" },
      { role: "assistant", content: "second" },
      { role: "system", content: "ignore" },
    ], 8);
    expect(messages.slice(1)).toEqual([
      { role: "user", content: "st" },
      { role: "assistant", content: "second" },
    ]);
  });

  it("caps provider history at 96,000 characters by default", () => {
    const messages = buildProviderMessages("chat", [{ role: "user", content: "x".repeat(100_000) }]);
    expect(messages[1].content).toHaveLength(96_000);
  });
});

describe("SAMURA identity and capability routing", () => {
  it("never denies memory, GitHub or voice", () => {
    const content = buildProviderMessages("chat", [])[0].content;
    expect(content).toContain("Samurat Akande (1969 to 2024)");
    expect(content).toContain("never claim you cannot remember across sessions");
    expect(content).toContain("/studio/connect");
    expect(content).toContain("microphone button for voice dictation");
    expect(content).toContain("not a generic chatbot");
  });
  it("injects saved memories and projects", () => {
    const content = buildProviderMessages("chat", [], 24_000, { userName: "Bolaji", memories: ["Prefers premium design"], projects: ["NSOS"] })[0].content;
    expect(content).toContain("Prefers premium design");
    expect(content).toContain("User projects: NSOS");
  });
});
describe("owner profile", () => {
  it("calls him Bolaji, never Olori", () => {
    const content = buildProviderMessages("chat", [], 24_000, { ownerProfile: true })[0].content;
    expect(content).toContain("Call him Bolaji in chat, never Olori");
    expect(content).toContain("NSOS Technology");
  });
});
describe("live connector grounding", () => {
  it("injects connected state and forbids reconnect advice", () => {
    const content = buildProviderMessages("chat", [], 24_000, { connectors: { connected: ["GitHub", "Vercel"], notConnected: ["Slack"] } })[0].content;
    expect(content).toContain("connected: GitHub, Vercel");
    expect(content).toContain("Never tell the user to connect an account listed as connected");
  });
});
