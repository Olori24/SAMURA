import { describe, expect, it } from "vitest";
import { extractPage, fetchPageEvidence, isPublicIp, validateFetchUrl } from "./web-fetch";

describe("web fetch SSRF guard", () => {
  it("accepts public HTTPS and rejects unsafe URLs", () => {
    expect(validateFetchUrl("https://example.com/page").hostname).toBe("example.com");
    for (const bad of [
      "http://example.com/",
      "https://localhost/admin",
      "https://service.internal/",
      "https://127.0.0.1/",
      "https://10.0.0.5/",
      "https://172.16.0.9/",
      "https://192.168.1.1/",
      "https://169.254.169.254/latest/meta-data/",
      "https://[::1]/",
      "https://user:pass@example.com/",
      "https://example.com:8443/",
      "https://intranet/",
      "not a url",
    ]) {
      expect(() => validateFetchUrl(bad), bad).toThrow();
    }
  });

  it("classifies public and private addresses", () => {
    expect(isPublicIp("93.184.216.34")).toBe(true);
    expect(isPublicIp("8.8.8.8")).toBe(true);
    expect(isPublicIp("192.168.0.1")).toBe(false);
    expect(isPublicIp("100.64.0.1")).toBe(false);
    expect(isPublicIp("224.0.0.1")).toBe(false);
    expect(isPublicIp("::1")).toBe(false);
    expect(isPublicIp("fe80::1")).toBe(false);
    expect(isPublicIp("fd00::1")).toBe(false);
    expect(isPublicIp("::ffff:127.0.0.1")).toBe(false);
    expect(isPublicIp("2606:2800:220:1:248:1893:25c8:1946")).toBe(true);
  });

  it("blocks hosts whose DNS answers point at private addresses", async () => {
    await expect(fetchPageEvidence("https://rebind.example.com/", {
      resolve: async () => [{ address: "127.0.0.1" }],
      fetchImpl: async () => { throw new Error("must not fetch"); },
    })).rejects.toThrow(/private or reserved/);
  });

  it("revalidates redirect hops and refuses private targets", async () => {
    await expect(fetchPageEvidence("https://example.com/start", {
      resolve: async () => [{ address: "93.184.216.34" }],
      fetchImpl: async () => new Response(null, { status: 302, headers: { location: "https://169.254.169.254/" } }),
    })).rejects.toThrow(/private or reserved/);
  });

  it("extracts title, headings and text with an evidence hash", async () => {
    const html = "<html><head><title>Example Page</title><meta name=\"description\" content=\"A test page\"></head>" +
      "<body><h1>Hello</h1><script>evil()</script><p>Real content here.</p><a href=\"/x\">link</a></body></html>";
    const { evidence, extract } = await fetchPageEvidence("https://example.com/", {
      resolve: async () => [{ address: "93.184.216.34" }],
      fetchImpl: async () => new Response(html, { status: 200, headers: { "content-type": "text/html; charset=utf-8" } }),
    });
    expect(extract.title).toBe("Example Page");
    expect(extract.headings).toEqual(["Hello"]);
    expect(extract.text).toContain("Real content here.");
    expect(extract.text).not.toContain("evil");
    expect(evidence.status).toBe(200);
    expect(evidence.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(evidence.bytes).toBeGreaterThan(0);
  });

  it("rejects non text content types and oversized bodies", async () => {
    await expect(fetchPageEvidence("https://example.com/file.pdf", {
      resolve: async () => [{ address: "93.184.216.34" }],
      fetchImpl: async () => new Response("pdf", { status: 200, headers: { "content-type": "application/pdf" } }),
    })).rejects.toThrow(/cannot be read/);
    await expect(fetchPageEvidence("https://example.com/big", {
      resolve: async () => [{ address: "93.184.216.34" }],
      fetchImpl: async () => new Response("x".repeat(600_000), { status: 200, headers: { "content-type": "text/plain" } }),
    })).rejects.toThrow(/size limit/);
  });

  it("extractPage strips scripts and decodes entities", () => {
    const extract = extractPage("<title>Fish &amp; Chips</title><style>.x{}</style><p>One&nbsp;two</p>");
    expect(extract.title).toBe("Fish & Chips");
    expect(extract.text).toContain("One two");
  });
});
