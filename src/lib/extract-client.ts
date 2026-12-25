export type ExtractedFile = {
  filename: string;
  kind: "pdf" | "docx" | "xlsx";
  text: string;
  truncated: boolean;
  warnings: string[];
};

/** PDF, DOCX and XLSX are extracted on the server; the file itself is
 * not stored. Text files never take this path. */
export async function extractFileOnServer(file: File, purpose: "chat" | "analysis"): Promise<ExtractedFile> {
  const form = new FormData();
  form.set("file", file);
  form.set("purpose", purpose);
  const response = await fetch("/api/files/extract", { method: "POST", body: form });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "That file could not be extracted.");
  return data as ExtractedFile;
}
