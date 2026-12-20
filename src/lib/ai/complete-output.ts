/**
 * Complete-output engine.
 *
 * SAMURA must never hand back a truncated code dump. When a model stops
 * because it hit the output limit, or stops mid code fence, the caller
 * continues the same answer seamlessly until it is genuinely complete.
 * Finished answers expose every code file for download or saving as a
 * workspace document, so the user gets runnable files, not fragments.
 */

export type CodeFile = {
  path: string;
  language: string;
  content: string;
  complete: boolean;
};

const FENCE = /^```([^\s`]*)\s*$/;

/** True when the markdown ends inside an unclosed code fence. */
export function hasUnclosedCodeFence(text: string): boolean {
  let open = false;
  for (const line of text.split("\n")) {
    if (FENCE.test(line.trim())) open = !open;
  }
  return open;
}

/**
 * Decide whether an answer must be continued. `finishReason` is the
 * provider value ("length" means the output cap cut the answer off).
 */
export function needsContinuation(
  finishReason: string | null | undefined,
  text: string,
): boolean {
  if (!text.trim()) return false;
  if (finishReason === "length") return true;
  return hasUnclosedCodeFence(text);
}

/** Messages that resume an answer exactly where it stopped. */
export function continuationMessages(partial: string) {
  return [
    { role: "assistant" as const, content: partial },
    {
      role: "user" as const,
      content:
        "Continue exactly where you stopped, in one small chunk of at most about 900 tokens of real content. Do not repeat anything already written, do not restart the file, and do not add a preamble or reasoning. Stop after the chunk even mid file: you will be asked to continue again until every file is complete, close every code fence, and the run and test instructions are finished.",
    },
  ];
}

const EXTENSIONS: Record<string, string> = {
  ts: "ts", tsx: "tsx", js: "js", jsx: "jsx", mjs: "mjs", cjs: "cjs",
  py: "py", python: "py", typescript: "ts", javascript: "js", rb: "rb", go: "go", rs: "rs", java: "java", kt: "kt",
  php: "php", html: "html", css: "css", scss: "scss", json: "json",
  yaml: "yaml", yml: "yml", toml: "toml", sql: "sql", sh: "sh",
  bash: "sh", md: "md", markdown: "md", txt: "txt", csv: "csv",
  dockerfile: "Dockerfile", env: "env.example",
};

function safePath(raw: string, language: string, index: number): string {
  const cleaned = raw
    .trim()
    .replace(/^\/+/, "")
    .replace(/\.\.(\/|$)/g, "")
    .replace(/[^A-Za-z0-9._/-]/g, "-");
  if (cleaned && cleaned.includes(".")) return cleaned;
  if (cleaned) return cleaned;
  const ext = EXTENSIONS[language.toLowerCase()] ?? "txt";
  return ext === "Dockerfile" ? "Dockerfile" : `file-${index + 1}.${ext}`;
}

/**
 * Extract every code file from a markdown answer. Supports the SAMURA
 * convention ```language:path/to/file.ext and plain fences, which get a
 * generated filename from their language. Unclosed fences are reported
 * with complete=false so callers never present a fragment as runnable.
 */
export function extractCodeFiles(markdown: string): CodeFile[] {
  const files: CodeFile[] = [];
  const lines = markdown.split("\n");
  let inFence = false;
  let language = "";
  let declaredPath = "";
  let buffer: string[] = [];

  const flush = (complete: boolean) => {
    const content = buffer.join("\n").replace(/\n$/, "");
    if (content.trim()) {
      files.push({
        path: safePath(declaredPath, language, files.length),
        language: language || "text",
        content: content + "\n",
        complete,
      });
    }
    buffer = [];
    language = "";
    declaredPath = "";
  };

  for (const line of lines) {
    const match = line.trim().match(FENCE);
    if (match && !inFence) {
      inFence = true;
      const info = match[1] ?? "";
      const colon = info.indexOf(":");
      if (colon > 0) {
        language = info.slice(0, colon);
        declaredPath = info.slice(colon + 1);
      } else {
        language = info;
        declaredPath = "";
      }
      continue;
    }
    if (match && inFence) {
      inFence = false;
      flush(true);
      continue;
    }
    if (inFence) buffer.push(line);
  }
  if (inFence) flush(false);
  return files;
}

/** One downloadable bundle containing every complete file, clearly split. */
export function buildFileBundle(files: readonly CodeFile[]): string {
  return files
    .filter((file) => file.complete)
    .map(
      (file) =>
        `===== ${file.path} =====\n${file.content}`,
    )
    .join("\n");
}

export function isCompleteAnswer(
  finishReason: string | null | undefined,
  text: string,
): boolean {
  return Boolean(text.trim()) && !needsContinuation(finishReason, text);
}
