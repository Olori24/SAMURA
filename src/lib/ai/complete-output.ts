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

const FENCE = /^(`{3,})([^\s`]*)\s*$/;

/** True when the markdown ends inside an unclosed code fence. */
export function hasUnclosedCodeFence(text: string): boolean {
  let openTicks = 0;
  let nested = 0;
  let markdownFile = false;
  for (const line of text.split("\n")) {
    const match = line.trim().match(FENCE);
    if (!match) continue;
    const ticks = match[1].length;
    const info = match[2] ?? "";
    if (!openTicks) {
      openTicks = ticks;
      nested = 0;
      markdownFile = /(?:^|:)(?:[^\s]*\.md|md|markdown)$/i.test(info) || /\.md$/i.test(info);
    } else if (markdownFile && ticks === openTicks && info) {
      // A labelled fence inside a README is example content, not the
      // end of the README file.
      nested += 1;
    } else if (markdownFile && ticks === openTicks && !info && nested > 0) {
      nested -= 1;
    } else if (ticks >= openTicks && !info) {
      openTicks = 0;
      markdownFile = false;
    }
  }
  return openTicks > 0;
}

/** Exact file path named by a heading or label line, if any. */
function headingPath(line: string): string | null {
  const cleaned = line.trim()
    .replace(/^#{1,6}\s+/, "")
    .replace(/^(?:file|filename|path)\s*:\s*/i, "")
    .replace(/^\*\*(.+)\*\*$/, "$1")
    .replace(/^`([^`]+)`$/, "$1")
    .trim();
  if (/^(?:[\w.-]+\/)*[\w.-]+\.[A-Za-z0-9]+$/.test(cleaned)) return cleaned;
  if (/^README$/i.test(cleaned)) return "README.md";
  return null;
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
  // A manifest is a contract even when every delivered fence was
  // generic: file-1.html style names must continue into named files,
  // never pass as a complete five file delivery.
  if (missingPromisedFiles(text, files).length > 0) return true;
  const declared = files.filter((file) => file.complete && file.declared);
  return declared.length > 0 &&
    (missingReferencedFiles(text, files).length > 0 || readmeNeedsLocalServer(files));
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
  const files = extractCodeFiles(partial);
  const truncated = files.find((file) => !file.complete && file.declared);
  if (truncated) return truncated.path;
  if (readmeNeedsLocalServer(files)) {
    return files.find((file) => /(?:^|\/)README(?:\.[a-z]+)?$/i.test(file.path))?.path ?? "README.md";
  }
  const missing = [...(missingOverride ?? [...missingPromisedFiles(partial), ...missingReferencedFiles(partial)])]
    .filter((path, index, all) => all.indexOf(path) === index);
  return missing[0] ?? null;
}

/** Messages that resume an answer exactly where it stopped, one file per step. */
export function continuationMessages(partial: string, missingOverride?: string[]) {
  const truncated = extractCodeFiles(partial).find((file) => !file.complete && file.declared);
  const next = nextMissingFile(partial, missingOverride);
  const files = extractCodeFiles(partial);
  const readmeCorrection = Boolean(next && /(?:^|\/)README(?:\.[a-z]+)?$/i.test(next) && readmeNeedsLocalServer(files));
  const readmeModuleRule = next && /(?:^|\/)README(?:\.[a-z]+)?$/i.test(next) && usesBrowserModules(files)
    ? " This build uses browser ES modules, so the README run instruction must start a local server, for example python3 -m http.server 8000, then open http://localhost:8000. Never tell the user to open index.html directly or use a file:// URL, because module imports fail there."
    : "";
  const instruction = readmeCorrection
    ? "Continue exactly where you stopped. Redeliver ONLY the corrected file " + next + " complete in its own code fence labelled with its exact path, close the fence, then stop." + readmeModuleRule + " Do not repeat any other file, do not restate the manifest, and do not add a preamble or reasoning. Never write that you will continue with the next chunk."
    : truncated
    ? "Continue exactly where you stopped, mid file. Finish ONLY the truncated file " +
      truncated.path +
      " now: output the remaining content of that same file from the exact stopping point, then close its code fence and stop. Do not restart the file, Do not repeat anything already written, do not start any other file, and do not add a preamble or reasoning. You will be asked again for the next missing file. Never write that you will continue with the next chunk."
    : next
      ? "Continue exactly where you stopped. Deliver ONLY this one missing file now: " +
        next +
        ". Output it complete in its own code fence labelled with its exact path, close the fence, then stop." + readmeModuleRule + " Do not deliver any other file in this step, Do not repeat anything already written, do not restate the manifest, and do not add a preamble or reasoning. You will be asked again for the next missing file, and after the last one for exact install, run and test instructions. Never write that you will continue with the next chunk."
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
  let openTicks = 0;
  let nested = 0;
  let language = "";
  let declaredPath = "";
  let buffer: string[] = [];
  let fenceIsManifest = false;
  let recentProse: string[] = [];
  // Plain README section: heading names README.md, body is prose with
  // no fence. Capture it as the delivered file instead of dropping it.
  let plainReadme: string[] | null = null;

  const flushPlainReadme = () => {
    if (plainReadme && plainReadme.join("\n").trim()) {
      files.push({
        path: "README.md",
        language: "md",
        content: plainReadme.join("\n").trim() + "\n",
        complete: true,
        declared: true,
      });
    }
    plainReadme = null;
  };

  const flush = (complete: boolean) => {
    const content = buffer.join("\n").replace(/\n$/, "");
    if (content.trim() && !fenceIsManifest && (declaredPath || !isFileTree(content))) {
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
    fenceIsManifest = false;
    nested = 0;
    openTicks = 0;
  };

  for (const line of lines) {
    const match = line.trim().match(FENCE);
    if (match && !inFence) {
      // A fence right after a README heading is the README itself.
      const heading = [...recentProse].reverse().map(headingPath).find(Boolean) ?? null;
      if (plainReadme && !plainReadme.join("\n").trim()) plainReadme = null;
      else flushPlainReadme();
      inFence = true;
      openTicks = match[1].length;
      nested = 0;
      const info = match[2] ?? "";
      const colon = info.indexOf(":");
      if (colon > 0) {
        language = info.slice(0, colon);
        declaredPath = info.slice(colon + 1);
      } else {
        language = info;
        // Named heading before a plain fence names the file:
        // "## index.html" then ```html is index.html, not file-1.html.
        declaredPath = heading ?? "";
      }
      fenceIsManifest = !declaredPath &&
        /\b(file manifest|manifest|files included|file list|project structure|folder structure)\b/i.test(recentProse.join("\n"));
      recentProse = [];
      continue;
    }
    if (match && inFence) {
      const ticks = match[1].length;
      const info = match[2] ?? "";
      const markdownFile = /\.md$/i.test(declaredPath) || /^(?:md|markdown)$/i.test(language);
      if (markdownFile && ticks === openTicks && info) {
        // Nested example fence inside README content.
        nested += 1;
        buffer.push(line);
        continue;
      }
      if (markdownFile && ticks === openTicks && !info && nested > 0) {
        nested -= 1;
        buffer.push(line);
        continue;
      }
      if (ticks >= openTicks && !info) {
        inFence = false;
        flush(true);
        continue;
      }
      buffer.push(line);
      continue;
    }
    if (inFence) { buffer.push(line); continue; }
    const named = headingPath(line);
    if (named && /^(?:#|\*\*|`|file\s*:)/i.test(line.trim())) {
      flushPlainReadme();
      if (/(?:^|\/)README\.md$/i.test(named)) plainReadme = [];
      recentProse = [line.trim()];
      continue;
    }
    if (plainReadme) plainReadme.push(line);
    else if (line.trim()) recentProse = [...recentProse.slice(-2), line.trim()];
  }
  if (inFence) flush(false);
  flushPlainReadme();
  // Generic fences under a manifest take the promised names in order,
  // matched by extension, so the panel shows exactly the five named
  // files instead of file-1.html to file-5.md.
  const promised = promisedFiles(markdown);
  if (promised.length >= 2) {
    const taken = new Set(files.filter((f) => f.declared).map((f) => f.path));
    for (const file of files) {
      if (file.declared || !file.complete) continue;
      const ext = file.path.split(".").pop()?.toLowerCase();
      const matchPath = promised.find((path) =>
        !taken.has(path) && path.split(".").pop()?.toLowerCase() === ext);
      if (matchPath) {
        file.path = matchPath;
        file.declared = true;
        taken.add(matchPath);
      }
    }
  }
  const declaredPaths = new Set(files.filter((f) => f.declared).map((f) => f.path));
  const declaredNames = new Set([...declaredPaths].map((path) => path.split("/").pop()));
  const withoutManifest = files.filter((file) => {
    if (file.declared) return true;
    const tokens = [...file.content.matchAll(/(?:[\w.-]+\/)*[\w.-]+\.[A-Za-z0-9]+/g)].map((m) => m[0]);
    if (tokens.length < 3) return true;
    const matched = tokens.filter((token) => declaredPaths.has(token) || declaredNames.has(token.split("/").pop()));
    return matched.length < 3 || matched.length / tokens.length < 0.8;
  });
  return withoutManifest.filter((file, index) =>
    !withoutManifest.some((later, laterIndex) =>
      laterIndex > index && later.path === file.path && later.complete && file.declared &&
      (!file.complete || /(?:^|\/)README(?:\.[a-z]+)?$/i.test(file.path))));
}


/** True when a fence holds a file tree or plain manifest list, not file content. */
export function isFileTree(content: string): boolean {
  const lines = content.split("\n").map((line) => line.trim()).filter(Boolean);
  const branches = lines.filter((line) => /(?:├──|└──)/.test(line));
  if (branches.length >= 2) return true;
  // Plain or described manifest: most lines start with a file path,
  // optionally numbered, bulleted, in a tree, or followed by a
  // separator and a short description. A heading line is allowed.
  const manifestLines = lines.filter((line) => {
    const cleaned = line
      .replace(/^[│|\s]*(?:├──|└──)\s*/, "")
      .replace(/^(?:[-*]|\d+[.)])\s+/, "")
      .replace(/^`|`$/g, "");
    return /^(?:[\w.-]+\/)*[\w.-]+\.[A-Za-z0-9]+`?(?:\s*(?:[-:–—]|\|)\s*.*)?$/.test(cleaned) ||
      /^[\w.-]+\/$/.test(cleaned);
  });
  const heading = lines.some((line) => /\b(file manifest|manifest|files included|file list|project structure)\b/i.test(line));
  return manifestLines.length >= 2 &&
    (manifestLines.length / lines.length >= 0.6 || (heading && manifestLines.length >= 3));
}

/** Declared paths delivered complete more than once in the raw answer. */
export function duplicateDeclaredPaths(markdown: string): string[] {
  const counts = new Map<string, number>();
  for (const match of markdown.matchAll(/^```[^\s`:]*:([^\s`]+)\s*$/gm)) {
    const path = match[1];
    counts.set(path, (counts.get(path) ?? 0) + 1);
  }
  return [...counts.entries()].filter(([, count]) => count > 1).map(([path]) => path);
}

/** True when delivered browser code loads ES modules. */
export function usesBrowserModules(files: readonly CodeFile[]): boolean {
  return files.some((file) => file.complete && file.declared && (
    (/\.html?$/i.test(file.path) && /<script[^>]+type\s*=\s*["']module["']/i.test(file.content)) ||
    (/\.[cm]?js$/i.test(file.path) && /^\s*(?:import\s|export\s)/m.test(file.content))
  ));
}

const LOCAL_SERVER = /\b(?:python3?\s+-m\s+http\.server|npx\s+(?:serve|http-server|live-server)|php\s+-S|npm\s+(?:run\s+)?(?:dev|start|serve)|pnpm\s+(?:dev|start|serve)|yarn\s+(?:dev|start|serve)|bun\s+(?:run\s+)?(?:dev|start|serve))\b/i;

/**
 * Browser ES modules cannot be opened from file:// in mainstream
 * browsers: imports are blocked. A README that only says open
 * index.html is an unreliable run instruction, so delivery is not
 * complete until it starts a local server instead.
 */
export function readmeNeedsLocalServer(files: readonly CodeFile[]): boolean {
  if (!usesBrowserModules(files)) return false;
  const readme = files.find((file) => file.complete && file.declared &&
    /(?:^|\/)README(?:\.[a-z]+)?$/i.test(file.path));
  return Boolean(readme && !LOCAL_SERVER.test(readme.content));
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
