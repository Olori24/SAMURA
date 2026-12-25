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
const tabBar = readFileSync(new URL("../components/mobile-tab-bar.tsx", import.meta.url), "utf8");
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
    // One pattern for chat and studio, rendered once from the layout.
    expect(tabBar).toContain('className="samura-tabbar"');
    expect(tabBar).toContain('aria-current={active ? "page" : undefined}');
    expect(chat).not.toContain('className="samura-tabbar"');
    for (const label of ["Chat", "Workspace", "Studio", "Files", "Connect"]) {
      expect(tabBar).toContain(`label: "${label}"`);
    }
    expect(tabBar).toContain('pathname.startsWith("/chat")');
    expect(css).toContain("body:has(.samura-sidebar-open) .samura-tabbar");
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

  it("all premium and memorial text carries zero em or en dashes", () => {
    for (const source of [landing, memorial, currencyNote, chatSource, loginSource, css, worker]) {
      expect(source).not.toContain("\u2014");
      expect(source).not.toContain("\u2013");
    }
  });
});
