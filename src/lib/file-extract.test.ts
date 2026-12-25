import { deflateRawSync, deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { extractFileText, FileExtractError } from "./file-extract";

/* Minimal ZIP writer for fixtures (stored or deflated, correct CRC). */
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
function makeZip(parts: Array<{ name: string; content: string; declaredSize?: number }>): Buffer {
  const chunks: Buffer[] = [];
  const directory: Buffer[] = [];
  let offset = 0;
  for (const part of parts) {
    const name = Buffer.from(part.name);
    const raw = Buffer.from(part.content);
    const compressed = deflateRawSync(raw);
    const declared = part.declaredSize ?? raw.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(crc32(raw), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(declared, 22);
    local.writeUInt16LE(name.length, 26);
    chunks.push(local, name, compressed);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc32(raw), 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(declared, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(offset, 42);
    directory.push(central, name);
    offset += local.length + name.length + compressed.length;
  }
  const directoryBuffer = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(directoryBuffer.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...chunks, directoryBuffer, end]);
}

const DOCX = makeZip([
  { name: "[Content_Types].xml", content: "<Types/>" },
  {
    name: "word/document.xml",
    content: "<w:document><w:body>"
      + "<w:p><w:r><w:t>Quarterly report</w:t></w:r></w:p>"
      + "<w:p><w:r><w:t xml:space=\"preserve\">Revenue grew &amp; costs fell.</w:t></w:r></w:p>"
      + "<w:tbl><w:tr><w:tc><w:p><w:r><w:t>Lagos</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>42</w:t></w:r></w:p></w:tc></w:tr></w:tbl>"
      + "</w:body></w:document>",
  },
]);

const XLSX = makeZip([
  { name: "xl/workbook.xml", content: "<workbook><sheets><sheet name=\"Sales\" r:id=\"rId1\"/><sheet name=\"Notes\" r:id=\"rId2\"/></sheets></workbook>" },
  { name: "xl/_rels/workbook.xml.rels", content: "<Relationships><Relationship Id=\"rId1\" Target=\"worksheets/sheet1.xml\"/><Relationship Id=\"rId2\" Target=\"worksheets/sheet2.xml\"/></Relationships>" },
  { name: "xl/sharedStrings.xml", content: "<sst><si><t>City</t></si><si><t>Lagos</t></si></sst>" },
  { name: "xl/worksheets/sheet1.xml", content: "<worksheet><sheetData><row><c t=\"s\"><v>0</v></c><c><v>1200</v></c><c t=\"b\"><v>1</v></c></row><row><c t=\"s\"><v>1</v></c><c t=\"inlineStr\"><is><t>inline note</t></is></c></row></sheetData></worksheet>" },
  { name: "xl/worksheets/sheet2.xml", content: "<worksheet><sheetData><row><c t=\"str\"><f>CONCAT(A1)</f><v>cached value</v></c></row></sheetData></worksheet>" },
]);

function makePdf(contentStream: string, extra = ""): Buffer {
  const compressed = deflateSync(Buffer.from(contentStream, "latin1"));
  return Buffer.concat([
    Buffer.from("%PDF-1.4\n1 0 obj<</Length " + compressed.length + "/Filter/FlateDecode>>stream\n", "latin1"),
    compressed,
    Buffer.from("\nendstream endobj\n" + extra + "trailer<<>>\n%%EOF", "latin1"),
  ]);
}

describe("DOCX extraction", () => {
  it("extracts paragraphs, entities and table cells", () => {
    const result = extractFileText("report.docx", DOCX, 30_000);
    expect(result.kind).toBe("docx");
    expect(result.text).toContain("Quarterly report");
    expect(result.text).toContain("Revenue grew & costs fell.");
    expect(result.text).toContain("Lagos\t42");
    expect(result.truncated).toBe(false);
  });

  it("rejects a renamed ZIP without word/document.xml", () => {
    const zip = makeZip([{ name: "hello.txt", content: "hello" }]);
    expect(() => extractFileText("fake.docx", zip, 30_000)).toThrow(/not a Word document/);
  });

  it("rejects zip bombs by declared expanded size and ratio", () => {
    const bomb = makeZip([{ name: "word/document.xml", content: "x".repeat(1000), declaredSize: 50_000_000 }]);
    expect(() => extractFileText("bomb.docx", bomb, 30_000)).toThrow(FileExtractError);
    const ratio = makeZip([{ name: "word/document.xml", content: "x".repeat(500_000) }]);
    expect(() => extractFileText("ratio.docx", ratio, 30_000)).toThrow(/zip bomb guard/);
  });

  it("truncates honestly at the character cap", () => {
    const result = extractFileText("report.docx", DOCX, 10);
    expect(result.truncated).toBe(true);
    expect(result.text.length).toBeLessThanOrEqual(10);
  });
});

describe("XLSX extraction", () => {
  it("extracts sheets, shared strings, inline strings, numbers and cached formula values", () => {
    const result = extractFileText("sales.xlsx", XLSX, 30_000);
    expect(result.text).toContain("Sheet: Sales");
    expect(result.text).toContain("City\t1200\tTRUE");
    expect(result.text).toContain("Lagos\tinline note");
    expect(result.text).toContain("Sheet: Notes");
    expect(result.text).toContain("cached value");
    expect(result.warnings.join(" ")).toContain("last calculated values");
  });

  it("rejects a DOCX renamed to XLSX", () => {
    expect(() => extractFileText("fake.xlsx", DOCX, 30_000)).toThrow(/not an Excel workbook/);
  });
});

describe("PDF extraction", () => {
  it("extracts Tj, TJ with word gaps, escapes and hex strings", () => {
    const pdf = makePdf("BT /F1 12 Tf (Hello \\(SAMURA\\)) Tj [(Quarterly) -250 (report)] TJ <4865782074657874> Tj ET");
    const result = extractFileText("doc.pdf", pdf, 30_000);
    expect(result.text).toContain("Hello (SAMURA)");
    expect(result.text).toContain("Quarterly report");
    expect(result.text).toContain("Hex text");
  });

  it("rejects encrypted PDFs and non-PDFs", () => {
    const encrypted = makePdf("BT (Secret text here) Tj ET", "trailer<</Encrypt 2 0 R>>\n");
    expect(() => extractFileText("secret.pdf", encrypted, 30_000)).toThrow(/Encrypted/);
    expect(() => extractFileText("fake.pdf", Buffer.from("not a pdf at all"), 30_000)).toThrow(/not a PDF/);
  });

  it("says scanned PDFs need OCR instead of inventing text", () => {
    const imageOnly = makePdf("q 612 0 0 792 0 0 cm /Im1 Do Q");
    expect(() => extractFileText("scan.pdf", imageOnly, 30_000)).toThrow(/OCR/);
  });

  it("maps subset-font glyph codes through the font ToUnicode cmap", () => {
    const cmap = "/CIDInit begincmap 3 beginbfchar <01> <0057> <02> <0061> <03> <006C> endbfchar endcmap";
    const compressedCmap = deflateSync(Buffer.from(cmap, "latin1"));
    const content = deflateSync(Buffer.from("BT /F1 20 Tf<01020301020301020301> Tj ET", "latin1"));
    const pdf = Buffer.concat([
      Buffer.from("%PDF-1.4\n5 0 obj<</Type/Font/Subtype/TrueType/ToUnicode 6 0 R>>endobj\n7 0 obj<</Font<</F1 5 0 R>>>>endobj\n6 0 obj<</Length " + compressedCmap.length + "/Filter/FlateDecode>>stream\n", "latin1"),
      compressedCmap,
      Buffer.from("\nendstream endobj\n8 0 obj<</Length " + content.length + "/Filter/FlateDecode>>stream\n", "latin1"),
      content,
      Buffer.from("\nendstream endobj\ntrailer<<>>\n%%EOF", "latin1"),
    ]);
    expect(extractFileText("subset.pdf", pdf, 30_000).text).toContain("Wal");
  });

  it("rejects oversized uploads before parsing", () => {
    expect(() => extractFileText("big.pdf", Buffer.alloc(4_000_001), 30_000)).toThrow(/4 MB/);
  });
});
