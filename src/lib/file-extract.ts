import { inflateRawSync, inflateSync } from "node:zlib";

/**
 * Server-side text extraction for PDF, DOCX and XLSX with zero new
 * dependencies (Node zlib only). Honest limits, enforced here and stated
 * in the UI:
 * - Uploads are capped, magic bytes must match the extension, encrypted
 *   files are rejected, and nothing is stored.
 * - ZIP containers (DOCX/XLSX) are guarded against zip bombs: entry
 *   count, per-entry and total uncompressed size, and compression ratio
 *   are checked from the central directory before any inflation, and
 *   inflation itself is output-capped.
 * - PDF: text operators in unencrypted files only. Scanned or image-only
 *   PDFs yield no text (no OCR). Fonts with custom encodings and no
 *   usable ToUnicode map may extract imperfectly.
 * - XLSX: cached cell values only, formulas are never evaluated.
 * - DOCX: body text, tables, footnotes and endnotes. Headers, footers,
 *   text boxes and embedded objects are not extracted.
 */

export const MAX_EXTRACT_UPLOAD_BYTES = 4_000_000;
export const MAX_ZIP_ENTRIES = 512;
export const MAX_ZIP_ENTRY_BYTES = 10_000_000;
export const MAX_ZIP_TOTAL_BYTES = 20_000_000;
export const MAX_ZIP_RATIO = 100;
export const MAX_PDF_STREAM_BYTES = 5_000_000;
export const MAX_PDF_TOTAL_STREAM_BYTES = 20_000_000;

export type ExtractKind = "pdf" | "docx" | "xlsx";

export type ExtractResult = {
  kind: ExtractKind;
  text: string;
  truncated: boolean;
  warnings: string[];
};

export class FileExtractError extends Error {}

export function extractKindForFilename(filename: string): ExtractKind | null {
  const dot = filename.lastIndexOf(".");
  if (dot <= 0) return null;
  const ext = filename.slice(dot).toLowerCase();
  if (ext === ".pdf") return "pdf";
  if (ext === ".docx") return "docx";
  if (ext === ".xlsx") return "xlsx";
  return null;
}

function fail(message: string): never {
  throw new FileExtractError(message);
}

function capText(text: string, maxChars: number, maxLines = Number.POSITIVE_INFINITY): { text: string; truncated: boolean } {
  let cleaned = text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  let truncated = false;
  const lines = cleaned.split("\n");
  if (lines.length > maxLines) { cleaned = lines.slice(0, maxLines).join("\n").trimEnd(); truncated = true; }
  if (cleaned.length <= maxChars) return { text: cleaned, truncated };
  return { text: cleaned.slice(0, maxChars).trimEnd(), truncated: true };
}

/* ---------------- ZIP (DOCX / XLSX container) ---------------- */

type ZipEntry = {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
};

function readZipDirectory(buffer: Buffer): ZipEntry[] {
  if (buffer.length < 22 || buffer.readUInt32LE(0) !== 0x04034b50) {
    fail("This file is not a valid Office document (missing ZIP signature).");
  }
  // Find End Of Central Directory, scanning the maximum comment window.
  const scanStart = Math.max(0, buffer.length - (65_535 + 22));
  let eocd = -1;
  for (let i = buffer.length - 22; i >= scanStart; i -= 1) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) fail("This Office document is damaged (no ZIP directory found).");
  const entryCount = buffer.readUInt16LE(eocd + 10);
  const directorySize = buffer.readUInt32LE(eocd + 12);
  const directoryOffset = buffer.readUInt32LE(eocd + 16);
  if (entryCount > MAX_ZIP_ENTRIES) fail("This document contains too many parts to extract safely.");
  if (directoryOffset + directorySize > buffer.length) fail("This Office document is damaged (directory out of bounds).");

  const entries: ZipEntry[] = [];
  let totalUncompressed = 0;
  let cursor = directoryOffset;
  for (let index = 0; index < entryCount; index += 1) {
    if (cursor + 46 > buffer.length || buffer.readUInt32LE(cursor) !== 0x02014b50) {
      fail("This Office document is damaged (bad directory entry).");
    }
    const flags = buffer.readUInt16LE(cursor + 8);
    const method = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const uncompressedSize = buffer.readUInt32LE(cursor + 24);
    const nameLength = buffer.readUInt16LE(cursor + 28);
    const extraLength = buffer.readUInt16LE(cursor + 30);
    const commentLength = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);
    const name = buffer.subarray(cursor + 46, cursor + 46 + nameLength).toString("utf8");
    if (flags & 0x1) fail("Encrypted Office documents cannot be extracted. Remove the password and try again.");
    if (uncompressedSize > MAX_ZIP_ENTRY_BYTES) fail("A part of this document is too large to extract safely.");
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > MAX_ZIP_TOTAL_BYTES) fail("This document expands too large to extract safely (zip bomb guard).");
    if (compressedSize > 0 && uncompressedSize / compressedSize > MAX_ZIP_RATIO) {
      fail("This document has a suspicious compression ratio and was rejected (zip bomb guard).");
    }
    entries.push({ name, method, compressedSize, uncompressedSize, localHeaderOffset });
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function readZipEntry(buffer: Buffer, entry: ZipEntry): Buffer {
  const offset = entry.localHeaderOffset;
  if (offset + 30 > buffer.length || buffer.readUInt32LE(offset) !== 0x04034b50) {
    fail("This Office document is damaged (bad part header).");
  }
  const nameLength = buffer.readUInt16LE(offset + 26);
  const extraLength = buffer.readUInt16LE(offset + 28);
  const dataStart = offset + 30 + nameLength + extraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > buffer.length) fail("This Office document is damaged (part out of bounds).");
  const data = buffer.subarray(dataStart, dataEnd);
  let output: Buffer;
  if (entry.method === 0) {
    output = Buffer.from(data);
  } else if (entry.method === 8) {
    try {
      output = inflateRawSync(data, { maxOutputLength: entry.uncompressedSize + 1 });
    } catch {
      fail("A part of this document could not be decompressed safely.");
    }
  } else {
    fail("This document uses an unsupported compression method.");
  }
  if (output.length !== entry.uncompressedSize) {
    fail("This Office document is damaged (part size mismatch).");
  }
  return output;
}

function zipPart(buffer: Buffer, entries: ZipEntry[], name: string): string | null {
  const entry = entries.find((item) => item.name === name);
  if (!entry) return null;
  return readZipEntry(buffer, entry).toString("utf8");
}

/* ---------------- XML helpers ---------------- */

export function decodeXmlEntities(value: string): string {
  return value
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => safeCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function safeCodePoint(code: number): string {
  if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return "";
  return String.fromCodePoint(code);
}

/** Text of every <prefix:t> run, with paragraph/row/cell breaks. */
function officeXmlToText(xml: string): string {
  let output = "";
  const tokenPattern = /<[^>]+>|[^<]+/g;
  let inTextRun = false;
  let cellDepth = 0;
  for (const match of xml.matchAll(tokenPattern)) {
    const token = match[0];
    if (token.startsWith("<")) {
      const tag = token.replace(/^<\/?/, "").split(/[\s/>]/)[0];
      if (tag === "w:t" || tag === "a:t") inTextRun = !token.startsWith("</");
      else if (tag === "w:tab") output += "\t";
      else if (tag === "w:br" || tag === "w:cr") output += "\n";
      else if (tag === "w:tc") { cellDepth += token.startsWith("</") ? -1 : 1; if (token.startsWith("</")) output += "\t"; }
      else if (tag === "w:p" && token.startsWith("</")) output += cellDepth > 0 ? " " : "\n";
      else if (tag === "w:tr" && token.startsWith("</")) output += "\n";
    } else if (inTextRun) {
      output += decodeXmlEntities(token);
    }
  }
  return output.replace(/ +\t/g, "\t").replace(/\t+\n/g, "\n").replace(/\t{2,}/g, "\t");
}

function extractDocx(buffer: Buffer, maxChars: number, maxLines: number): ExtractResult {
  const entries = readZipDirectory(buffer);
  const document = zipPart(buffer, entries, "word/document.xml");
  if (!document) fail("This file is not a Word document (word/document.xml is missing). It may be a renamed ZIP file.");
  const warnings = ["Headers, footers, text boxes and embedded objects are not extracted."];
  let text = officeXmlToText(document);
  for (const part of ["word/footnotes.xml", "word/endnotes.xml"]) {
    const extra = zipPart(buffer, entries, part);
    if (extra) {
      const extraText = officeXmlToText(extra).trim();
      if (extraText) text += "\n\n" + extraText;
    }
  }
  const capped = capText(text, maxChars, maxLines);
  if (!capped.text) fail("No readable text was found in this Word document.");
  return { kind: "docx", ...capped, warnings };
}

/* ---------------- XLSX ---------------- */

function sharedStrings(xml: string | null): string[] {
  if (!xml) return [];
  const strings: string[] = [];
  for (const si of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    let value = "";
    for (const t of si[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) value += decodeXmlEntities(t[1]);
    strings.push(value);
  }
  return strings;
}

function xmlAttribute(tag: string, name: string): string {
  const match = tag.match(new RegExp(name.replace(":", "\\:") + '="([^"]*)"'));
  return match ? decodeXmlEntities(match[1]) : "";
}

function extractXlsx(buffer: Buffer, maxChars: number, maxLines: number): ExtractResult {
  const entries = readZipDirectory(buffer);
  const workbook = zipPart(buffer, entries, "xl/workbook.xml");
  if (!workbook) fail("This file is not an Excel workbook (xl/workbook.xml is missing). It may be a renamed ZIP file.");
  const warnings = ["Formulas show their last calculated values only. Charts and images are not extracted."];
  const shared = sharedStrings(zipPart(buffer, entries, "xl/sharedStrings.xml"));

  const rels = zipPart(buffer, entries, "xl/_rels/workbook.xml.rels") ?? "";
  const relTargets = new Map<string, string>();
  for (const rel of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = xmlAttribute(rel[0], "Id");
    const target = xmlAttribute(rel[0], "Target").replace(/^\//, "").replace(/^xl\//, "");
    if (id && target) relTargets.set(id, "xl/" + target.replace(/^\.\//, ""));
  }

  const sheets: Array<{ name: string; path: string }> = [];
  for (const sheet of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const name = xmlAttribute(sheet[0], "name") || "Sheet";
    const relId = xmlAttribute(sheet[0], "r:id");
    const path = relTargets.get(relId);
    if (path) sheets.push({ name, path });
  }
  if (!sheets.length) {
    for (const entry of entries.filter((item) => /^xl\/worksheets\/sheet\d+\.xml$/.test(item.name))) {
      sheets.push({ name: entry.name.replace(/^.*\//, "").replace(/\.xml$/, ""), path: entry.name });
    }
  }
  if (!sheets.length) fail("No worksheets were found in this Excel workbook.");

  const sections: string[] = [];
  let totalRows = 0;
  for (const sheet of sheets.slice(0, 20)) {
    const xml = zipPart(buffer, entries, sheet.path);
    if (!xml) continue;
    const lines: string[] = ["Sheet: " + sheet.name];
    for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>|<row\b[^>]*\/>/g)) {
      totalRows += 1;
      if (totalRows > 2_000) break;
      const cells: string[] = [];
      const rowXml = row[1] ?? "";
      for (const cell of rowXml.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>|<c\b([^>]*)\/>/g)) {
        const attrs = cell[1] ?? cell[3] ?? "";
        const inner = cell[2] ?? "";
        const type = xmlAttribute("<c" + attrs + ">", "t");
        const rawValue = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "";
        let value = "";
        if (type === "s") value = shared[Number(rawValue)] ?? "";
        else if (type === "inlineStr") {
          for (const t of inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) value += decodeXmlEntities(t[1]);
        } else if (type === "b") value = rawValue === "1" ? "TRUE" : "FALSE";
        else value = decodeXmlEntities(rawValue);
        cells.push(value.replace(/[\t\n\r]+/g, " "));
      }
      while (cells.length && cells[cells.length - 1] === "") cells.pop();
      if (cells.some((cell) => cell !== "")) lines.push(cells.join("\t"));
    }
    if (lines.length > 1) sections.push(lines.join("\n"));
    if (totalRows > 2_000) { warnings.push("Only the first 2,000 rows were extracted."); break; }
  }
  if (sheets.length > 20) warnings.push("Only the first 20 sheets were extracted.");
  const capped = capText(sections.join("\n\n"), maxChars, maxLines);
  if (!capped.text) fail("No readable cell values were found in this Excel workbook.");
  return { kind: "xlsx", ...capped, warnings };
}

/* ---------------- PDF ---------------- */

const WIN_ANSI_HIGH: Record<number, string> = {
  0x80: "\u20ac", 0x82: "\u201a", 0x83: "\u0192", 0x84: "\u201e", 0x85: "\u2026",
  0x86: "\u2020", 0x87: "\u2021", 0x88: "\u02c6", 0x89: "\u2030", 0x8a: "\u0160",
  0x8b: "\u2039", 0x8c: "\u0152", 0x8e: "\u017d", 0x91: "\u2018", 0x92: "\u2019",
  0x93: "\u201c", 0x94: "\u201d", 0x95: "\u2022", 0x96: "-", 0x97: "-",
  0x98: "\u02dc", 0x99: "\u2122", 0x9a: "\u0161", 0x9b: "\u203a", 0x9c: "\u0153",
  0x9e: "\u017e", 0x9f: "\u0178",
};

function decodePdfBytes(bytes: Buffer, toUnicode: Map<number, string> | null): string {
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let output = "";
    for (let i = 2; i + 1 < bytes.length; i += 2) output += String.fromCharCode(bytes.readUInt16BE(i));
    return output;
  }
  if (toUnicode && bytes.length) {
    // Subset fonts use 1-byte glyph codes, CID fonts 2-byte codes. Pick
    // the width whose codes actually hit the ToUnicode map.
    let oneHits = 0;
    for (const byte of bytes) if (toUnicode.has(byte)) oneHits += 1;
    let twoHits = 0;
    const pairs = Math.floor(bytes.length / 2);
    for (let i = 0; i + 1 < bytes.length; i += 2) if (toUnicode.has(bytes.readUInt16BE(i))) twoHits += 1;
    const useTwo = pairs > 0 && twoHits / pairs > oneHits / bytes.length;
    if ((useTwo && twoHits > 0) || (!useTwo && oneHits > 0)) {
      let mapped = "";
      if (useTwo) {
        for (let i = 0; i + 1 < bytes.length; i += 2) {
          const code = bytes.readUInt16BE(i);
          mapped += toUnicode.get(code) ?? (code >= 32 && code < 127 ? String.fromCharCode(code) : "");
        }
      } else {
        for (const byte of bytes) {
          mapped += toUnicode.get(byte) ?? (byte >= 32 && byte < 127 ? String.fromCharCode(byte) : byte === 10 ? "\n" : "");
        }
      }
      return mapped;
    }
  }
  let output = "";
  for (const byte of bytes) output += WIN_ANSI_HIGH[byte] ?? String.fromCharCode(byte);
  return output;
}

function parsePdfLiteral(source: string, start: number): { bytes: Buffer; next: number } {
  // start points at "(" in a latin1 view of the content stream.
  const bytes: number[] = [];
  let depth = 1;
  let i = start + 1;
  while (i < source.length && depth > 0) {
    const char = source[i];
    if (char === "\\") {
      const next = source[i + 1] ?? "";
      const escapes: Record<string, number> = { n: 10, r: 13, t: 9, b: 8, f: 12, "(": 40, ")": 41, "\\": 92 };
      if (next in escapes) { bytes.push(escapes[next]); i += 2; }
      else if (next >= "0" && next <= "7") {
        let octal = next;
        let j = i + 2;
        while (j < source.length && octal.length < 3 && source[j] >= "0" && source[j] <= "7") { octal += source[j]; j += 1; }
        bytes.push(parseInt(octal, 8) & 0xff);
        i = j;
      } else if (next === "\n" || next === "\r") {
        i += next === "\r" && source[i + 2] === "\n" ? 3 : 2;
      } else { bytes.push(next.charCodeAt(0) & 0xff); i += 2; }
    } else if (char === "(") { depth += 1; bytes.push(40); i += 1; }
    else if (char === ")") { depth -= 1; if (depth > 0) bytes.push(41); i += 1; }
    else { bytes.push(char.charCodeAt(0) & 0xff); i += 1; }
  }
  return { bytes: Buffer.from(bytes), next: i };
}

function parseCmap(stream: string): Map<number, string> {
  const map = new Map<number, string>();
  for (const block of stream.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      map.set(parseInt(pair[1], 16), decodePdfBytes(Buffer.from(pair[2].padStart(pair[2].length + (pair[2].length % 2), "0"), "hex"), null));
    }
  }
  for (const block of stream.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const range of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      const from = parseInt(range[1], 16);
      const to = parseInt(range[2], 16);
      const base = parseInt(range[3], 16);
      if (to - from > 4096) continue;
      for (let code = from; code <= to; code += 1) map.set(code, String.fromCharCode(base + (code - from)));
    }
    // Array form: <from> <to> [<u1> <u2> ...]
    for (const range of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*\[([^\]]*)\]/g)) {
      const from = parseInt(range[1], 16);
      const targets = [...range[3].matchAll(/<([0-9a-fA-F]+)>/g)];
      targets.forEach((target, index) => {
        map.set(from + index, decodePdfBytes(Buffer.from(target[1].padStart(target[1].length + (target[1].length % 2), "0"), "hex"), null));
      });
    }
  }
  return map;
}

/**
 * Resolve content-stream font names (/F1, /TT0, ...) to their ToUnicode
 * maps via font objects. A name that points at different fonts on
 * different pages is ambiguous and dropped rather than guessed.
 */
function resolveFontMaps(whole: string, cmapByObject: Map<number, Map<number, string>>): Map<string, Map<number, string>> {
  const cmapByFontObject = new Map<number, Map<number, string>>();
  for (const match of whole.matchAll(/(\d+)\s+\d+\s+obj\b/g)) {
    const segment = whole.slice(match.index, match.index + 4000);
    const end = segment.indexOf("endobj");
    const dict = end >= 0 ? segment.slice(0, end) : segment;
    if (dict.includes("stream")) continue;
    const toUnicode = dict.match(/\/ToUnicode\s+(\d+)\s+\d+\s+R/);
    if (!toUnicode) continue;
    const cmap = cmapByObject.get(Number(toUnicode[1]));
    if (cmap) cmapByFontObject.set(Number(match[1]), cmap);
  }
  const byName = new Map<string, Map<number, string>>();
  const ambiguous = new Set<string>();
  for (const match of whole.matchAll(/\/([A-Za-z][A-Za-z0-9_+.-]*)\s+(\d+)\s+\d+\s+R/g)) {
    const cmap = cmapByFontObject.get(Number(match[2]));
    if (!cmap) continue;
    const existing = byName.get(match[1]);
    if (existing && existing !== cmap) ambiguous.add(match[1]);
    else byName.set(match[1], cmap);
  }
  for (const name of ambiguous) byName.delete(name);
  return byName;
}

function pdfContentToText(content: string, fontMaps: Map<string, Map<number, string>>, fallback: Map<number, string> | null): string {
  let output = "";
  let i = 0;
  let currentFont: Map<number, string> | null = fallback;
  const pendingStrings: string[] = [];
  while (i < content.length) {
    const char = content[i];
    if (char === "(") {
      const parsed = parsePdfLiteral(content, i);
      pendingStrings.push(decodePdfBytes(parsed.bytes, currentFont));
      i = parsed.next;
      continue;
    }
    if (char === "<" && content[i + 1] !== "<") {
      const end = content.indexOf(">", i);
      if (end < 0) break;
      const hex = content.slice(i + 1, end).replace(/[^0-9a-fA-F]/g, "");
      if (hex.length >= 2) {
        pendingStrings.push(decodePdfBytes(Buffer.from(hex.padEnd(hex.length + (hex.length % 2), "0"), "hex"), currentFont));
      }
      i = end + 1;
      continue;
    }
    if (char === "/") {
      const fontSelect = content.slice(i).match(/^\/([A-Za-z][A-Za-z0-9_+.-]*)\s+[\d.]+\s+Tf\b/);
      if (fontSelect) {
        currentFont = fontMaps.get(fontSelect[1]) ?? fallback;
        i += fontSelect[0].length;
        continue;
      }
    }
    const kern = content.slice(i).match(/^-?\d+(?:\.\d+)?/);
    if (kern && pendingStrings.length && Number(kern[0]) <= -120) {
      pendingStrings.push(" ");
      i += kern[0].length;
      continue;
    }
    const operator = content.slice(i).match(/^(Tj|TJ|'|"|Td|TD|T\*|ET)\b/);
    if (operator && (i === 0 || /[\s\]>]/.test(content[i - 1]))) {
      const op = operator[1];
      if (op === "Tj" || op === "TJ" || op === "'" || op === '"') {
        if (op === "'" || op === '"') output += "\n";
        output += pendingStrings.join("");
        pendingStrings.length = 0;
        if (op === "Tj" || op === "'" || op === '"') output += " ";
      } else if (op === "Td" || op === "TD" || op === "T*" || op === "ET") {
        output += "\n";
        pendingStrings.length = 0;
      }
      i += op.length;
      continue;
    }
    i += 1;
  }
  return output.replace(/[ ]+\n/g, "\n").replace(/ {2,}/g, " ");
}

function extractPdf(buffer: Buffer, maxChars: number, maxLines: number): ExtractResult {
  const header = buffer.subarray(0, 1024).toString("latin1");
  if (!header.includes("%PDF-")) fail("This file is not a PDF (missing PDF signature).");
  const whole = buffer.toString("latin1");
  if (/\/Encrypt\b/.test(whole)) fail("Encrypted or password-protected PDFs cannot be extracted. Remove the password and try again.");

  const streams: string[] = [];
  const streamObjectIds: Array<number | null> = [];
  let totalStreamBytes = 0;
  const streamPattern = /stream\r?\n|stream\r|stream\n/g;
  let match: RegExpExecArray | null;
  while ((match = streamPattern.exec(whole)) !== null) {
    const dataStart = match.index + match[0].length;
    const dataEnd = whole.indexOf("endstream", dataStart);
    if (dataEnd < 0) break;
    streamPattern.lastIndex = dataEnd + 9;
    const dictionary = whole.slice(Math.max(0, match.index - 1024), match.index);
    const raw = buffer.subarray(dataStart, dataEnd);
    const trimmed = raw.length && raw[raw.length - 1] === 10 ? raw.subarray(0, raw.length - (raw[raw.length - 2] === 13 ? 2 : 1)) : raw;
    let decoded: Buffer;
    if (/\/FlateDecode\b/.test(dictionary)) {
      try {
        decoded = inflateSync(trimmed, { maxOutputLength: MAX_PDF_STREAM_BYTES + 1 });
      } catch {
        continue; // A damaged or oversized stream is skipped, never fatal.
      }
      if (decoded.length > MAX_PDF_STREAM_BYTES) continue;
    } else if (/\/Filter\b/.test(dictionary)) {
      continue; // Image and other filters carry no extractable text here.
    } else {
      if (trimmed.length > MAX_PDF_STREAM_BYTES) continue;
      decoded = Buffer.from(trimmed);
    }
    totalStreamBytes += decoded.length;
    if (totalStreamBytes > MAX_PDF_TOTAL_STREAM_BYTES) {
      fail("This PDF expands too large to extract safely.");
    }
    streams.push(decoded.toString("latin1"));
    const objectStart = whole.lastIndexOf(" obj", match.index);
    const objectId = objectStart > 0 ? whole.slice(Math.max(0, objectStart - 16), objectStart).match(/(\d+)\s+\d+$/) : null;
    streamObjectIds.push(objectId ? Number(objectId[1]) : null);
  }
  if (!streams.length) fail("No readable text streams were found in this PDF. Scanned or image-only PDFs need OCR, which SAMURA does not do yet.");

  const cmapByObject = new Map<number, Map<number, string>>();
  streams.forEach((stream, index) => {
    const objectId = streamObjectIds[index];
    if (objectId !== null && (stream.includes("beginbfchar") || stream.includes("beginbfrange"))) {
      const cmap = parseCmap(stream);
      if (cmap.size) cmapByObject.set(objectId, cmap);
    }
  });
  const fontMaps = resolveFontMaps(whole, cmapByObject);
  // A single ToUnicode map in the whole file is safe as a fallback;
  // several maps without font resolution would corrupt text if guessed.
  const fallback = cmapByObject.size === 1 ? [...cmapByObject.values()][0] : null;
  const warnings = ["Scanned pages are not OCR-read. Layout, tables and reading order may differ from the PDF."];
  let text = "";
  for (const stream of streams) {
    if (!stream.includes("BT")) continue;
    const pageText = [...pdfContentToText(stream, fontMaps, fallback)].filter((char) => { const code = char.charCodeAt(0); return code === 9 || code === 10 || (code >= 32 && code !== 127); }).join("").trim();
    if (pageText) text += (text ? "\n\n" : "") + pageText;
    if (text.length > maxChars * 2) break;
  }
  const capped = capText(text, maxChars, maxLines);
  if (!capped.text || capped.text.replace(/[^a-zA-Z0-9]/g, "").length < 10) {
    fail("No readable text was found in this PDF. Scanned or image-only PDFs need OCR, which SAMURA does not do yet.");
  }
  return { kind: "pdf", ...capped, warnings };
}

/* ---------------- Entry point ---------------- */

export function extractFileText(filename: string, buffer: Buffer, maxChars: number, maxLines = Number.POSITIVE_INFINITY): ExtractResult {
  if (!buffer.length) fail("The selected file is empty.");
  if (buffer.length > MAX_EXTRACT_UPLOAD_BYTES) {
    fail("PDF, DOCX and XLSX files must be no larger than 4 MB for extraction.");
  }
  const kind = extractKindForFilename(filename);
  if (!kind) fail("Choose a PDF, DOCX, XLSX or supported text file.");
  if (kind === "pdf") return extractPdf(buffer, maxChars, maxLines);
  if (kind === "docx") return extractDocx(buffer, maxChars, maxLines);
  return extractXlsx(buffer, maxChars, maxLines);
}
