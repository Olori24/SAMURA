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
  /** True when the fence carried an exact path, not a generated name. */
  declared: boolean;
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

/** True when the answer stops by promising more content later. */
export function hasContinuationPromise(text: string): boolean {
  const tail = text.slice(-800);
  return /(continue with (?:the )?next chunk|next chunk\s*:|continued in (?:the )?next|i(?:'ll| will) continue|remaining files?\s*:|to be continued)/i.test(tail);
}

/**
 * Decide whether an answer must be continued. `finishReason` is the
 * provider value ("length" means the output cap cut the answer off).
 * A model can also stop cleanly (finish "stop") after promising the
 * next chunk, or after delivering only part of its own file manifest:
 * run 3168f93b promised 13 files, delivered 3, and ended with
 * "Continue with the next chunk". That is incomplete, not delivered.
 */
export function needsContinuation(
  finishReason: string | null | undefined,
  text: string,
): boolean {
  if (!text.trim()) return false;
  if (finishReason === "length") return true;
  if (hasUnclosedCodeFence(text)) return true;
  if (hasContinuationPromise(text)) return true;
  const files = extractCodeFiles(text);
  const declared = files.filter((file) => file.complete && file.declared);
  return declared.length > 0 &&
    (missingPromisedFiles(text, files).length > 0 || missingReferencedFiles(text, files).length > 0);
}

/**
 * The single next file a continuation step must deliver: a truncated
 * (unclosed) declared file first, otherwise the first promised or
 * referenced file that is still missing. One file per step keeps each
 * provider round small enough to finish and close its fence, instead
 * of one long output that truncates mid file and drops the rest
 * (23 Dec 2026 rerun: data.js truncated, app.js and README.md lost).
 */
export function nextMissingFile(partial: string, missingOverride?: string[]): string | null {
  const truncated = extractCodeFiles(partial).find((file) => !file.complete && file.declared);
  if (truncated) return truncated.path;
  const missing = [...(missingOverride ?? [...missingPromisedFiles(partial), ...missingReferencedFiles(partial)])]
    .filter((path, index, all) => all.indexOf(path) === index);
  return missing[0] ?? null;
}

/** Messages that resume an answer exactly where it stopped, one file per step. */
export function continuationMessages(partial: string, missingOverride?: string[]) {
  const truncated = extractCodeFiles(partial).find((file) => !file.complete && file.declared);
  const next = nextMissingFile(partial, missingOverride);
  const instruction = truncated
    ? "Continue exactly where you stopped, mid file. Finish ONLY the truncated file " +
      truncated.path +
      " now: output the remaining content of that same file from the exact stopping point, then close its code fence and stop. Do not restart the file, Do not repeat anything already written, do not start any other file, and do not add a preamble or reasoning. You will be asked again for the next missing file. Never write that you will continue with the next chunk."
    : next
      ? "Continue exactly where you stopped. Deliver ONLY this one missing file now: " +
        next +
        ". Output it complete in its own code fence labelled with its exact path, close the fence, then stop. Do not deliver any other file in this step, Do not repeat anything already written, do not restate the manifest, and do not add a preamble or reasoning. You will be asked again for the next missing file, and after the last one for exact install, run and test instructions. Never write that you will continue with the next chunk."
      : "Continue exactly where you stopped, in one small chunk of at most about 900 tokens of real content. Do not repeat anything already written, do not restart the file, and do not add a preamble or reasoning. Stop after the chunk even mid file: you will be asked to continue again until every file is complete, close every code fence, and the run and test instructions are finished. Never write that you will continue with the next chunk.";
  return [
    { role: "assistant" as const, content: partial },
    { role: "user" as const, content: instruction },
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
    // A file tree manifest is a promise, not a delivered file. Counting
    // it made a 3 file delivery look like 4 files in run 3168f93b.
    if (content.trim() && (declaredPath || !isFileTree(content))) {
      files.push({
        path: safePath(declaredPath, language, files.length),
        language: language || "text",
        content: content + "\n",
        complete,
        declared: Boolean(declaredPath),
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
  // A restarted file replaces its truncated earlier copy: the panel
  // must show one complete file per path, never a fragment plus a
  // duplicate (23 Dec 2026 rerun showed 3 files including file-1.txt).
  // Only a truncated copy is replaced by its complete restart.
  // Duplicate complete files stay visible so the verifier fails them.
  return files.filter((file, index) =>
    file.complete || !files.some((later, laterIndex) =>
      laterIndex > index && later.path === file.path && later.complete));
}


/** True when a fence holds a file tree or plain manifest list, not file content. */
export function isFileTree(content: string): boolean {
  const lines = content.split("\n").map((line) => line.trim()).filter(Boolean);
  const branches = lines.filter((line) => /(?:├──|└──)/.test(line));
  if (branches.length >= 2) return true;
  // Plain manifest: most lines are bare file paths, no code punctuation.
  const pathLines = lines.filter((line) =>
    /^(?:[-*]\s*)?`?(?:[\w.-]+\/)*[\w.-]+\.[A-Za-z0-9]+`?$/.test(line));
  return lines.length >= 2 && pathLines.length >= 2 && pathLines.length / lines.length >= 0.8;
}

function cleanPromisedPath(raw: string): string {
  return raw.trim().replace(/^[`'"]+|[`'",.;:]+$/g, "").replace(/^\.\//, "");
}

function looksLikeFilePath(path: string): boolean {
  return /^(?:[\w.-]+\/)*[\w.-]+$/.test(path) &&
    (path.includes(".") || /(?:^|\/)(?:Dockerfile|Makefile|README|LICENSE)$/.test(path));
}

/**
 * Every file the answer promised: its tree or bullet manifest, plus
 * any "continue with the next chunk" or "remaining files" list. A
 * manifest is a contract. Delivering part of it is not delivery.
 */
export function promisedFiles(markdown: string): string[] {
  const promised: string[] = [];
  const add = (raw: string) => {
    const path = cleanPromisedPath(raw);
    if (looksLikeFilePath(path) && !promised.includes(path)) promised.push(path);
  };
  const stack: string[] = [];
  let inManifestList = false;
  let manifestLinesLeft = 0;
  for (const line of markdown.split("\n")) {
    const tree = line.match(/^([│| ]*?)(?:├──|└──)\s+(\S+)/);
    if (tree) {
      const depth = tree[1].length === 0 ? 1 : Math.floor((tree[1].length + 2) / 4) + 1;
      const name = tree[2];
      if (name.endsWith("/")) {
        stack[depth - 1] = name.slice(0, -1);
        stack.length = depth;
      } else {
        add([...stack.slice(0, depth - 1), name].join("/"));
      }
      continue;
    }
    if (/\b(file manifest|manifest|files included)\b/i.test(line) && !line.includes("```")) {
      inManifestList = true;
      manifestLinesLeft = 30;
      continue;
    }
    if (inManifestList) {
      if (line.includes("```")) { inManifestList = false; continue; }
      if (--manifestLinesLeft <= 0) { inManifestList = false; continue; }
      const bullet = line.match(/^\s*(?:[-*]|\d+[.)])\s+`?([\w./-]+)`?/);
      if (bullet) add(bullet[1]);
    }
  }
  for (const match of markdown.matchAll(/(?:continue with (?:the )?next chunk|remaining files?)\s*:([^\n]*)/gi)) {
    for (const token of match[1].matchAll(/`([^`]+)`/g)) add(token[1]);
  }
  return promised;
}

function sameDeliveredPath(promised: string, delivered: string): boolean {
  if (promised === delivered) return true;
  // Allow one root folder difference: manifest "db/seed.js" delivered
  // as "logistics-app/db/seed.js", or the reverse. A file delivered in
  // the wrong folder deeper than that still counts as missing.
  const a = promised.split("/");
  const b = delivered.split("/");
  if (Math.abs(a.length - b.length) !== 1) return false;
  const [shorter, longer] = a.length < b.length ? [a, b] : [b, a];
  return shorter.every((part, index) => part === longer[index + 1]);
}

/** Promised files with no complete labelled fence in the answer. */
export function missingPromisedFiles(markdown: string, files: readonly CodeFile[] = extractCodeFiles(markdown)): string[] {
  const delivered = files.filter((file) => file.complete && file.declared).map((file) => file.path);
  return promisedFiles(markdown).filter(
    (path) => !delivered.some((candidate) => sameDeliveredPath(path, candidate)),
  );
}

function resolveRelative(fromFile: string, specifier: string): string {
  const parts = fromFile.split("/").slice(0, -1);
  for (const part of specifier.split("/")) {
    if (part === "." || part === "") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/");
}

/**
 * Files the delivered code itself references but the answer never
 * delivered: the package.json entry point and start or seed scripts,
 * and relative imports. Run 3168f93b pointed "main" and "start" at a
 * server.js that was never delivered, so the app could not run.
 */
export function missingReferencedFiles(markdown: string, files: readonly CodeFile[] = extractCodeFiles(markdown)): string[] {
  const complete = files.filter((file) => file.complete && file.declared);
  const delivered = complete.map((file) => file.path);
  const extensions = ["", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".json", ".css"];
  const exists = (path: string) => {
    // A start script or import may name the compiled .js while the
    // delivered source is the .ts twin, and the reverse.
    const stem = path.replace(/\.[cm]?[tj]sx?$/, "");
    const variants = stem === path
      ? extensions.map((ext) => path + ext)
      : [path, stem + ".ts", stem + ".tsx", stem + ".js", stem + ".mjs", stem + ".jsx"];
    return variants.some((variant) => delivered.some((candidate) => sameDeliveredPath(variant, candidate))) ||
      extensions.slice(1).some((ext) => delivered.some((candidate) => sameDeliveredPath(path + "/index" + ext, candidate)));
  };
  const missing: string[] = [];
  const require_ = (path: string) => {
    const clean = cleanPromisedPath(path);
    if (clean && !exists(clean) && !missing.includes(clean)) missing.push(clean);
  };
  for (const file of complete) {
    if (/(?:^|\/)package\.json$/.test(file.path)) {
      try {
        const pkg = JSON.parse(file.content) as { main?: unknown; scripts?: Record<string, unknown> };
        if (typeof pkg.main === "string") require_(pkg.main);
        for (const script of Object.values(pkg.scripts ?? {})) {
          if (typeof script !== "string") continue;
          for (const match of script.matchAll(/\bnode\s+(?:--[\w-]+\s+)*([\w./-]+\.[cm]?js)\b/g)) require_(match[1]);
        }
      } catch { /* invalid package.json is reported by the verifier */ }
    }
    if (/\.[cm]?[tj]sx?$/.test(file.path)) {
      for (const match of file.content.matchAll(/(?:from\s+|import\s*\(|require\s*\()\s*["'](\.{1,2}\/[^"']+)["']/g)) {
        require_(resolveRelative(file.path, match[1]));
      }
    }
  }
  return missing;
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
