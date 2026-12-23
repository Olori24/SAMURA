import { describe, expect, it } from "vitest";
import {
  buildFileBundle,
  continuationMessages,
  extractCodeFiles,
  hasUnclosedCodeFence,
  isCompleteAnswer,
  needsContinuation,
} from "./complete-output";

describe("complete output engine", () => {
  it("continues when the provider cut the answer at the output limit", () => {
    expect(needsContinuation("length", "const a = 1;")).toBe(true);
    expect(needsContinuation("stop", "Done.")).toBe(false);
  });

  it("continues when a code fence is left unclosed", () => {
    const partial = "Here is the app:\n\n```tsx:src/app/page.tsx\nexport default function Page() {";
    expect(hasUnclosedCodeFence(partial)).toBe(true);
    expect(needsContinuation("stop", partial)).toBe(true);
    expect(isCompleteAnswer("stop", partial)).toBe(false);
  });

  it("resumes exactly where the answer stopped, without repeats", () => {
    const messages = continuationMessages("partial code");
    expect(messages[0]).toEqual({ role: "assistant", content: "partial code" });
    expect(messages[1].content).toContain("Do not repeat");
    expect(messages[1].content).toContain("close every code fence");
  });

  it("extracts named runnable files from a complete answer", () => {
    const answer = [
      "Build plan first.",
      "",
      "```tsx:src/app/page.tsx",
      "export default function Page() { return <main>Hello</main>; }",
      "```",
      "",
      "```json:package.json",
      '{ "name": "app", "private": true }',
      "```",
      "",
      "Run: npm install, then npm run dev.",
    ].join("\n");
    const files = extractCodeFiles(answer);
    expect(files).toHaveLength(2);
    expect(files[0].path).toBe("src/app/page.tsx");
    expect(files[0].complete).toBe(true);
    expect(files[0].content).toContain("Hello");
    expect(files[1].path).toBe("package.json");
    expect(buildFileBundle(files)).toContain("===== src/app/page.tsx =====");
    expect(buildFileBundle(files)).toContain("===== package.json =====");
  });

  it("names plain fences by language and marks fragments incomplete", () => {
    const files = extractCodeFiles("```python\nprint('hi')\n```\n\n```ts\nconst x =");
    expect(files[0].path).toBe("file-1.py");
    expect(files[0].complete).toBe(true);
    expect(files[1].complete).toBe(false);
    expect(buildFileBundle(files)).not.toContain("const x");
  });

  it("never lets a declared path escape the workspace", () => {
    const files = extractCodeFiles("```ts:../../etc/passwd.ts\nconst a = 1;\n```");
    expect(files[0].path).not.toContain("..");
  });
});

describe("manifest completeness, run 3168f93b regression", () => {
  const partial = [
    "**File manifest**",
    "",
    "```",
    "logistics-app/",
    "├── package.json",
    "├── .env.example",
    "├── README.md",
    "├── db/",
    "│   ├── schema.sql",
    "│   └── seed.js",
    "├── server.js",
    "├── middleware/",
    "│   ├── auth.js",
    "│   └── validate.js",
    "├── routes/",
    "│   ├── shipments.js",
    "│   ├── drivers.js",
    "│   ├── warehouses.js",
    "│   └── tracking.js",
    "└── tests/",
    "    └── shipments.test.js",
    "```",
    "",
    "```json:package.json",
    '{"name":"logistics-app","main":"server.js","scripts":{"start":"node server.js","seed":"node db/seed.js","test":"node --test tests/"}}',
    "```",
    "",
    "```text:.env.example",
    "PORT=3000",
    "```",
    "",
    "```sql:db/schema.sql",
    "CREATE TABLE shipments (id INTEGER PRIMARY KEY);",
    "```",
    "",
    "Continue with the next chunk: `db/seed.js`, `middleware/auth.js`, `middleware/validate.js`.",
  ].join("\n");

  it("parses every promised file from the tree manifest", async () => {
    const { promisedFiles } = await import("./complete-output");
    expect(promisedFiles(partial)).toHaveLength(13);
    expect(promisedFiles(partial)).toContain("routes/tracking.js");
    expect(promisedFiles(partial)).toContain("tests/shipments.test.js");
  });

  it("does not count the manifest tree as a delivered file", () => {
    const files = extractCodeFiles(partial);
    expect(files.map((file) => file.path)).toEqual(["package.json", ".env.example", "db/schema.sql"]);
  });

  it("names the 10 missing files and continues despite a clean stop", async () => {
    const { missingPromisedFiles, missingReferencedFiles } = await import("./complete-output");
    expect(missingPromisedFiles(partial)).toHaveLength(10);
    expect(missingPromisedFiles(partial)).toContain("README.md");
    expect(missingPromisedFiles(partial)).toContain("server.js");
    expect(missingReferencedFiles(partial)).toContain("server.js");
    expect(missingReferencedFiles(partial)).toContain("db/seed.js");
    expect(needsContinuation("stop", partial)).toBe(true);
    expect(isCompleteAnswer("stop", partial)).toBe(false);
    const messages = continuationMessages(partial);
    // One file per step: only the first missing file is requested.
    expect(messages[1].content).toContain("ONLY this one missing file");
    expect(messages[1].content).toContain("README.md");
    expect(messages[1].content).not.toContain("server.js");
    expect(messages[1].content).toContain("Do not repeat");
  });
});

describe("referenced file continuation", () => {
  it("continues on clean stop when package entry point was not delivered", () => {
    const partial = [
      "```json:package.json",
      '{"name":"app","main":"server.js","scripts":{"start":"node server.js"}}',
      "```",
      "Done.",
    ].join("\n");
    expect(needsContinuation("stop", partial)).toBe(true);
  });
});

describe("chunked one file delivery, 23 Dec 2026 rerun regression", () => {
  const rerun = [
    "**File manifest**",
    "- index.html",
    "- styles.css",
    "- data.js",
    "- app.js",
    "- README.md",
    "",
    "```html:index.html",
    "<!doctype html><html><body>Hi</body></html>",
    "```",
    "```css:styles.css",
    "body { margin: 0; }",
    "```",
    "```js:data.js",
    "export const rows = [",
    "  { name: \"Ada\", score:",
  ].join("\n");

  it("finishes the truncated file first, alone", async () => {
    const { nextMissingFile } = await import("./complete-output");
    expect(nextMissingFile(rerun)).toBe("data.js");
    const messages = continuationMessages(rerun);
    expect(messages[1].content).toContain("Finish ONLY the truncated file data.js");
    expect(messages[1].content).not.toContain("app.js");
    expect(needsContinuation("stop", rerun)).toBe(true);
  });

  it("then requests exactly one missing file per step", async () => {
    const { nextMissingFile, missingPromisedFiles } = await import("./complete-output");
    const finished = rerun + " 9 }];\n```\n";
    expect(missingPromisedFiles(finished)).toEqual(["app.js", "README.md"]);
    expect(nextMissingFile(finished)).toBe("app.js");
    const messages = continuationMessages(finished);
    expect(messages[1].content).toContain("ONLY this one missing file now: app.js");
    expect(messages[1].content).not.toContain("README.md");
  });

  it("does not count a plain manifest list as file-1.txt", () => {
    const answer = "```text\nindex.html\nstyles.css\ndata.js\napp.js\nREADME.md\n```\n\n```html:index.html\n<p>Hi</p>\n```";
    expect(extractCodeFiles(answer).map((file) => file.path)).toEqual(["index.html"]);
  });

  it("a restarted complete file replaces its truncated copy", () => {
    const answer = rerun + "\n```js:data.js\nexport const rows = [];\n```\n";
    const data = extractCodeFiles(answer).filter((file) => file.path === "data.js");
    expect(data).toHaveLength(1);
    expect(data[0].complete).toBe(true);
  });
});

describe("remaining defects, manifest sixth file and module README", () => {
  const five = [
    "**File manifest**",
    "```text",
    "1. index.html - page shell",
    "2. styles.css - styling",
    "3. data.js - records",
    "4. app.js - behaviour",
    "5. README.md - instructions",
    "```",
    "```html:index.html",
    '<script type="module" src="app.js"></script>',
    "```",
    "```css:styles.css",
    "body { margin: 0; }",
    "```",
    "```js:data.js",
    "export const rows = [];",
    "```",
    "```js:app.js",
    "import { rows } from './data.js'; console.log(rows);",
    "```",
    "```md:README.md",
    "# App. Open index.html in your browser.",
    "```",
  ].join("\n");

  it("excludes a described manifest fence, exactly five files remain", () => {
    expect(extractCodeFiles(five).map((file) => file.path)).toEqual([
      "index.html", "styles.css", "data.js", "app.js", "README.md",
    ]);
  });

  it("excludes any fence introduced as the manifest", () => {
    const answer = "File manifest:\n```\nThese are the files for the build\nindex.html and friends\n```\n```html:index.html\n<p>Hi</p>\n```";
    expect(extractCodeFiles(answer).map((file) => file.path)).toEqual(["index.html"]);
  });

  it("continues for a corrected README when modules have no local server", async () => {
    const { nextMissingFile, readmeNeedsLocalServer } = await import("./complete-output");
    expect(readmeNeedsLocalServer(extractCodeFiles(five))).toBe(true);
    expect(needsContinuation("stop", five)).toBe(true);
    expect(nextMissingFile(five)).toBe("README.md");
    const messages = continuationMessages(five);
    expect(messages[1].content).toContain("Redeliver ONLY the corrected file README.md");
    expect(messages[1].content).toContain("python3 -m http.server 8000");
    expect(messages[1].content).toContain("Never tell the user to open index.html directly");
  });

  it("accepts a local server README and the correction replaces the stale one", async () => {
    const { readmeNeedsLocalServer } = await import("./complete-output");
    const corrected = five + "\n```md:README.md\n# App. Run: python3 -m http.server 8000 then open http://localhost:8000\n```";
    const files = extractCodeFiles(corrected);
    expect(files).toHaveLength(5);
    expect(files.filter((file) => file.path === "README.md")).toHaveLength(1);
    expect(readmeNeedsLocalServer(files)).toBe(false);
    expect(needsContinuation("stop", corrected)).toBe(false);
  });
});

describe("extraction defects, 23 Dec 2026 final proof regression", () => {
  const manifest = ["**File manifest**","- index.html","- styles.css","- data.js","- app.js","- README.md",""].join("\n");
  it("named headings name plain fences, exactly five named files", () => {
    const answer = manifest + [
      "## index.html","```html",'<script type="module" src="app.js"></script>',"```",
      "## styles.css","```css","body { margin: 0; }","```",
      "## data.js","```js","export const rows = [];","```",
      "## app.js","```js","import { rows } from './data.js';","```",
      "## README.md","```md","# App. Run: python3 -m http.server 8000 then http://localhost:8000","```",
    ].join("\n");
    expect(extractCodeFiles(answer).map((f) => f.path)).toEqual(["index.html","styles.css","data.js","app.js","README.md"]);
    expect(needsContinuation("stop", answer)).toBe(false);
  });
  it("generic fences under a manifest take promised names in order", () => {
    const answer = manifest + [
      "```html",'<script type="module" src="app.js"></script>',"```",
      "```css","body { margin: 0; }","```",
      "```js","export const rows = [];","```",
      "```js","import { rows } from './data.js';","```",
      "```md","# App. Run: python3 -m http.server 8000 then http://localhost:8000","```",
    ].join("\n");
    expect(extractCodeFiles(answer).map((f) => f.path)).toEqual(["index.html","styles.css","data.js","app.js","README.md"]);
    expect(needsContinuation("stop", answer)).toBe(false);
  });
  it("plain text README under its heading is delivered", () => {
    const answer = manifest + [
      "```html:index.html",'<script type="module" src="app.js"></script>',"```",
      "```css:styles.css","body { margin: 0; }","```",
      "```js:data.js","export const rows = [];","```",
      "```js:app.js","import { rows } from './data.js';","```",
      "## README.md","","# App","","Run: python3 -m http.server 8000 then open http://localhost:8000",
    ].join("\n");
    const files = extractCodeFiles(answer);
    expect(files.map((f) => f.path)).toEqual(["index.html","styles.css","data.js","app.js","README.md"]);
    expect(files[4].content).toContain("http.server");
    expect(needsContinuation("stop", answer)).toBe(false);
  });
  it("nested fences inside README create no extra files", () => {
    const answer = manifest + [
      "```html:index.html",'<script type="module" src="app.js"></script>',"```",
      "```css:styles.css","body { margin: 0; }","```",
      "```js:data.js","export const rows = [];","```",
      "```js:app.js","import { rows } from './data.js';","```",
      "```md:README.md","# App","","Run:","```bash","python3 -m http.server 8000","```","Then open http://localhost:8000","```",
    ].join("\n");
    const files = extractCodeFiles(answer);
    expect(files.map((f) => f.path)).toEqual(["index.html","styles.css","data.js","app.js","README.md"]);
    expect(files[4].content).toContain("```bash");
    expect(hasUnclosedCodeFence(answer)).toBe(false);
    expect(needsContinuation("stop", answer)).toBe(false);
  });
  it("four backtick README fence keeps nested fences inside", () => {
    const answer = "````markdown:README.md\n# App\n```bash\npython3 -m http.server 8000\n```\n````";
    const files = extractCodeFiles(answer);
    expect(files.map((f) => f.path)).toEqual(["README.md"]);
    expect(files[0].content).toContain("http.server");
  });
  it("generic partial delivery under a manifest continues for named missing files", async () => {
    const { nextMissingFile } = await import("./complete-output");
    const answer = manifest + "```html\n<p>Hi</p>\n```";
    expect(needsContinuation("stop", answer)).toBe(true);
    expect(nextMissingFile(answer)).toBe("styles.css");
  });
});
