import { NextResponse } from "next/server";
import { getSession } from "@/lib/session";
import { checkDistributedRateLimit } from "@/lib/distributed-rate-limit";
import { isRuntimeConfigured } from "@/lib/runtime-config";
import { extractFileText, FileExtractError, MAX_EXTRACT_UPLOAD_BYTES } from "@/lib/file-extract";
import { isExtractableFilename } from "@/lib/file-analysis";

export const runtime = "nodejs";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store" } as const;
// Chat attachments cap at 30,000 characters; file analysis at 60,000
// characters and 2,000 lines. The purpose picks the honest cap.
const PURPOSES = {
  chat: { maxChars: 30_000, maxLines: Number.POSITIVE_INFINITY },
  analysis: { maxChars: 60_000, maxLines: 2_000 },
} as const;

export async function POST(request: Request) {
  if (!isRuntimeConfigured()) return NextResponse.json({ error: "SAMURA is not configured yet." }, { status: 503, headers: NO_STORE });
  const session = await getSession().catch(() => null);
  const user = session?.user;
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401, headers: NO_STORE });

  const rate = await checkDistributedRateLimit("file-extract:" + user.id, 10, 60_000);
  if (rate.unavailable) return NextResponse.json({ error: "File extraction is temporarily unavailable." }, { status: 503, headers: NO_STORE });
  if (!rate.allowed) return NextResponse.json({ error: "Too many file extractions. Try again in a minute." }, { status: 429, headers: { ...NO_STORE, "Retry-After": String(rate.retryAfterSeconds) } });

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_EXTRACT_UPLOAD_BYTES + 100_000) {
    return NextResponse.json({ error: "PDF, DOCX and XLSX files must be no larger than 4 MB for extraction." }, { status: 413, headers: NO_STORE });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Upload the file as form data." }, { status: 400, headers: NO_STORE });
  }
  const file = form.get("file");
  const purpose = form.get("purpose");
  if (!(file instanceof File) || (purpose !== "chat" && purpose !== "analysis")) {
    return NextResponse.json({ error: "Provide a PDF, DOCX or XLSX file to extract." }, { status: 400, headers: NO_STORE });
  }
  if (!isExtractableFilename(file.name)) {
    return NextResponse.json({ error: "Only PDF, DOCX and XLSX files are extracted here. Text files attach directly." }, { status: 400, headers: NO_STORE });
  }
  if (file.size > MAX_EXTRACT_UPLOAD_BYTES) {
    return NextResponse.json({ error: "PDF, DOCX and XLSX files must be no larger than 4 MB for extraction." }, { status: 413, headers: NO_STORE });
  }

  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    const limits = PURPOSES[purpose];
    const result = extractFileText(file.name, buffer, limits.maxChars, limits.maxLines);
    return NextResponse.json(
      { filename: file.name, kind: result.kind, text: result.text, truncated: result.truncated, warnings: result.warnings },
      { headers: NO_STORE },
    );
  } catch (cause) {
    if (cause instanceof FileExtractError) {
      return NextResponse.json({ error: cause.message }, { status: 400, headers: NO_STORE });
    }
    return NextResponse.json({ error: "That file could not be extracted. Try a different copy of the file." }, { status: 400, headers: NO_STORE });
  }
}
