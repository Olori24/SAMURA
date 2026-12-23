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
