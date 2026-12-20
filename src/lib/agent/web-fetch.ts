import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";

/**
 * Safe in-product web navigation: fetch and extract a public page
 * with evidence. This is not a full browser. There is no JavaScript
 * execution, no clicking, no form filling and no screenshot, because
 * no free sandboxed browser service is connected. What it does give
 * is a guarded read of a page the owner named, with a trace the
 * verifier can check: final URL, status, byte count and content hash.
 *
 * SSRF defences, in order: HTTPS only, no URL credentials, port 443
 * only, localhost and internal suffixes blocked, literal private or
 * reserved IPs blocked, DNS answers validated so every resolved
 * address must be public, redirects followed manually with every hop
 * revalidated, response size capped while streaming, content type
 * allowlist, hard timeout. Residual risk: DNS can change between the
 * check and the connect (rebinding). Closing that fully needs a
 * pinned-address fetch or an egress proxy, tracked as a known gate.
 */
export const MAX_FETCH_BYTES = 512_000;
export const MAX_EXTRACT_CHARS = 12_000;
const MAX_REDIRECTS = 3;

export function isPublicIp(ip: string): boolean {
  const v4 = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b, c] = [Number(v4[1]), Number(v4[2]), Number(v4[3])];
    if ([a, b, c, Number(v4[4])].some((n) => n > 255)) return false;
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a === 198 && b === 51 && c === 100) return false;
    if (a === 203 && b === 0 && c === 113) return false;
    if (a >= 224) return false;
    return true;
  }
  const lower = ip.toLowerCase();
  if (lower.includes(":")) {
    if (lower === "::1" || lower === "::") return false;
    if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) return false;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return false;
    if (lower.startsWith("::ffff:")) return isPublicIp(lower.slice(7));
    if (lower.startsWith("2001:db8")) return false;
    return /^[0-9a-f:]+$/.test(lower);
  }
  return false;
}

export function validateFetchUrl(raw: string): URL {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("Enter a valid page URL."); }
  if (url.protocol !== "https:") throw new Error("Only public HTTPS pages can be fetched.");
  if (url.username || url.password) throw new Error("URLs with embedded credentials are blocked.");
  if (url.port && url.port !== "443") throw new Error("Only the standard HTTPS port is allowed.");
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".")) {
    throw new Error("That host is not a public page.");
  }
  const literal = host.replace(/^\[|\]$/g, "");
  if (/^[\d.]+$/.test(literal) || literal.includes(":")) {
    if (!isPublicIp(literal)) throw new Error("That address is private or reserved and is blocked.");
  }
  return url;
}

export type DnsResolver = (host: string) => Promise<Array<{ address: string }>>;

const defaultResolver: DnsResolver = async (host) => lookup(host, { all: true, verbatim: true });

export async function assertPublicHost(url: URL, resolve: DnsResolver = defaultResolver): Promise<void> {
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (/^[\d.]+$/.test(host) || host.includes(":")) return;
  let answers: Array<{ address: string }>;
  try { answers = await resolve(host); } catch { throw new Error("That page host could not be resolved."); }
  if (!answers.length || answers.some((answer) => !isPublicIp(answer.address))) {
    throw new Error("That page resolves to a private or reserved address and is blocked.");
  }
}

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'");
}

export type PageExtract = { title: string; description: string; headings: string[]; text: string; linkCount: number };

export function extractPage(html: string): PageExtract {
  const title = decodeEntities(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  const description = decodeEntities(
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i)?.[1] ??
    html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i)?.[1] ?? "",
  ).replace(/\s+/g, " ").trim().slice(0, 500);
  const headings = [...html.matchAll(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi)]
    .map((m) => decodeEntities(m[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim())
    .filter(Boolean).slice(0, 12);
  const linkCount = [...html.matchAll(/<a\s[^>]*href=/gi)].length;
  const text = decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  ).replace(/\s+/g, " ").trim().slice(0, MAX_EXTRACT_CHARS);
  return { title, description, headings, text, linkCount };
}

export type BrowserEvidence = {
  url: string;
  finalUrl: string;
  status: number;
  title: string;
  bytes: number;
  contentHash: string;
  fetchedAt: string;
};

export async function fetchPageEvidence(
  rawUrl: string,
  options: { timeoutMs?: number; resolve?: DnsResolver; fetchImpl?: typeof fetch } = {},
): Promise<{ evidence: BrowserEvidence; extract: PageExtract }> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? 10_000;
  let url = validateFetchUrl(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicHost(url, options.resolve);
    const response = await fetchImpl(url, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      headers: { Accept: "text/html, text/plain, application/json", "User-Agent": "SAMURA-Agent/1.0 (owner requested page read)" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location || hop === MAX_REDIRECTS) throw new Error("That page redirected too many times.");
      url = validateFetchUrl(new URL(location, url).toString());
      continue;
    }
    if (!response.ok) throw new Error("Page fetch failed with status " + response.status + ".");
    const contentType = (response.headers.get("content-type") ?? "").toLowerCase();
    if (!/^(text\/html|text\/plain|application\/json|application\/xhtml\+xml)/.test(contentType)) {
      throw new Error("That page type cannot be read as text evidence.");
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error("That page returned no readable body.");
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_FETCH_BYTES) { await reader.cancel().catch(() => {}); throw new Error("That page is larger than the evidence size limit."); }
      chunks.push(value);
    }
    const body = new TextDecoder("utf-8", { fatal: false }).decode(
      chunks.reduce((all, chunk) => { const next = new Uint8Array(all.length + chunk.length); next.set(all); next.set(chunk, all.length); return next; }, new Uint8Array()),
    );
    const extract = contentType.startsWith("text/html") || contentType.includes("xhtml")
      ? extractPage(body)
      : { title: "", description: "", headings: [], text: body.replace(/\s+/g, " ").trim().slice(0, MAX_EXTRACT_CHARS), linkCount: 0 };
    return {
      extract,
      evidence: {
        url: rawUrl.slice(0, 2000),
        finalUrl: url.toString().slice(0, 2000),
        status: response.status,
        title: extract.title,
        bytes,
        contentHash: createHash("sha256").update(extract.text).digest("hex"),
        fetchedAt: new Date().toISOString(),
      },
    };
  }
  throw new Error("That page redirected too many times.");
}
