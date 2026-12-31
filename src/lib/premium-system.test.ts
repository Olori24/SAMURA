import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const landing = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");
const chat = readFileSync(new URL("../app/chat/page.tsx", import.meta.url), "utf8");
const login = readFileSync(new URL("../app/login/login-client.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const worker = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
const memorial = readFileSync(new URL("../app/memorial/page.tsx", import.meta.url), "utf8");
const currencyNote = readFileSync(new URL("../components/currency-note.tsx", import.meta.url), "utf8");
const chatSource = chat;
const loading = readFileSync(new URL("../components/samura-loading.tsx", import.meta.url), "utf8");
const layout = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
const studioAgent = readFileSync(new URL("../app/studio/agent/page.tsx", import.meta.url), "utf8");
const loginSource = login;

describe("SAMURA premium system", () => {
  it("landing tells the pain and solution story with honest limits", () => {
    expect(landing).toContain("Intelligence that remembers");
    expect(landing).toContain("The everyday pain");
    expect(landing).toContain("Illustrative");
    expect(landing).toContain("Setup required");
    expect(landing).toContain("SAMURA can make");
    expect(landing).toContain('href="/chat"');
    expect(landing).toContain('href="/privacy"');
    expect(landing).not.toContain('redirect("/chat")');
  });

  it("mobile tab bar has five labelled destinations and a clear active state", () => {
    expect(chat).toContain('className="samura-tabbar"');
    expect(chat).toContain('aria-current="page"');
    for (const label of ["Chat", "Search", "Studio", "Workspace", "More"]) {
      expect(chat).toContain(`<span>${label}</span>`);
    }
    expect(css).toContain(".samura-tabbar .samura-tab-active:after");
    expect(css).toContain(".samura-message-actions button span");
    expect(chat).toContain('aria-label="Tools"');
    expect(chat).toContain("samura-message-actions");
    expect(css).toContain("env(safe-area-inset-bottom)");
    expect(css).toContain("min-height:56px");
  });

  it("loaders are accessible and motion respects user preferences", () => {
    expect(loading).toContain('aria-busy="true"');
    expect(loading).toContain('role="status"');
    expect(css).toContain(".samura-skeleton");
    expect(css).toContain("prefers-reduced-motion:reduce");
    expect(css).toContain("forced-colors:active");
  });

  it("login links legal pages and uses the email keyboard", () => {
    expect(login).toContain('inputMode="email"');
    expect(login).toContain('href="/terms"');
    expect(login).toContain('href="/privacy"');
  });

  it("service worker never hides a new landing behind the old shell", () => {
    expect(worker).toContain('const CACHE = "samura-shell-v6"');
    expect(worker).toContain('if (url.pathname !== "/")');
  });

  it("memorial is reverent, human and free of invented biography", () => {
    expect(memorial).toContain("For my mother.");
    expect(memorial).toContain("Samurat");
    expect(memorial).toContain("Akande");
    expect(currencyNote).toContain("/memorial/currency-note.jpg");
    expect(currencyNote).toContain("1969 to 2024");
    expect(currencyNote).toContain("A woman of virtue and strength");
    expect(currencyNote).toContain("Not legal tender");
    expect(landing).toContain("CurrencyNote");
    expect(landing).toContain("Central Bank of Virtues edition");
    expect(landing).toContain("Unity and Progress");
    expect(memorial).toContain("CurrencyNote");
    expect(memorial).toContain("Samurat Akande");
    expect(landing).toContain("Samurat Akande");
    expect(memorial).toContain("Bolaji Waliu Akande");
    expect(memorial).toContain("Rest well, Mum.");
    expect(memorial).not.toContain("samura-banknote");
    expect(css).not.toContain(".samura-banknote");
    expect(css).toContain("--virtues-deep:#041f16");
    expect(css).toContain(".samura-currency-note-frame");
    expect(landing).toContain('href="/memorial"');
    expect(memorial).toContain("1969 to 2024");
    expect(memorial).not.toMatch(/born|died/);
  });

  it("NSOS Agent is a quiet internal link panel, never a floating widget", () => {
    expect(studioAgent).toContain("NSOS Agent, internal planning");
    expect(studioAgent).toContain('href="https://agent.nsos.top/"');
    expect(studioAgent).toContain("practice planning desk");
    expect(studioAgent).toContain("need owner approval and are never executed by the agent");
    expect(studioAgent).toContain("Do not enter SAMURA run material, documents, memories, secrets or personal records there.");
    expect(studioAgent).toContain("Nothing is sent from this page.");
    expect(studioAgent).not.toContain("agent.nsos.top/widget.js");
    for (const source of [layout, memorial, landing]) {
      expect(source).not.toContain("agent.nsos.top/widget.js");
      expect(source).not.toContain("agent.nsos.top");
    }
  });

  it("all premium and memorial text carries zero em or en dashes", () => {
    for (const source of [landing, memorial, currencyNote, chatSource, loginSource, css, worker, studioAgent]) {
      expect(source).not.toContain("\u2014");
      expect(source).not.toContain("\u2013");
    }
  });
});
