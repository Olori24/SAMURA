import { describe, expect, it } from "vitest";
import { isBuildGoal } from "./build-goal";
import { verifyAnswer } from "./lifecycle";

const FILES = [
  "Manifest: package.json, src/index.ts, README.md",
  "```json:package.json",
  '{"name":"logistics","scripts":{"start":"node src/index.js","test":"node --test"}}',
  "```",
  "```ts:src/index.ts",
  "export const shipments: string[] = [];",
  "```",
  "```md:README.md",
  "# Logistics. Install: npm install. Run: npm start. Test: npm test.",
  "```",
  "Install with npm install, run with npm start, test with npm test. ".repeat(20),
].join("\n");

describe("build goals", () => {
  it("detects the logistics build goal that delivered empty", () => {
    expect(isBuildGoal("Build me a complete logistics app. Plan it, build complete runnable files, test your work, and deliver the files with run instructions. Do not give me truncated code.")).toBe(true);
    expect(isBuildGoal("What is the latest news today?")).toBe(false);
    expect(isBuildGoal("Remember that I like tea")).toBe(false);
  });

  it("fails verification when a build answer has no files", () => {
    const result = verifyAnswer({ answer: "Here is a plan for your app.", evidence: [], sources: [], failedTools: [], requireFiles: true });
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toContain("complete runnable files");
  });

  it("passes verification when complete files and run instructions exist", () => {
    const result = verifyAnswer({ answer: FILES, evidence: [], sources: [], failedTools: [], requireFiles: true });
    expect(result.ok).toBe(true);
  });
});

describe("verifier manifest completeness", () => {
  it("fails the 13 promised, 3 delivered logistics run instead of delivering it", () => {
    const answer = [
      "```",
      "logistics-app/",
      "├── package.json",
      "├── README.md",
      "├── server.js",
      "└── routes/",
      "    └── shipments.js",
      "```",
      "```json:package.json",
      '{"name":"logistics-app","main":"server.js","scripts":{"start":"node server.js"}}',
      "```",
      "```text:.env.example",
      "PORT=3000",
      "```",
      "```sql:db/schema.sql",
      "CREATE TABLE shipments (id INTEGER PRIMARY KEY);",
      "```",
      "Continue with the next chunk: `server.js`.",
    ].join("\n");
    const result = verifyAnswer({ answer, evidence: [], sources: [], failedTools: [], requireFiles: true });
    expect(result.ok).toBe(false);
    const problems = result.problems.join(" ");
    expect(problems).toContain("not delivered");
    expect(problems).toContain("README.md");
    expect(problems).toContain("server.js");
    expect(problems).toContain("next chunk");
    expect(problems).toContain("no exact install");
  });

  it("fails placeholders, duplicates and invalid package.json", () => {
    const answer = [
      "```json:package.json",
      "{not json",
      "```",
      "```js:server.js",
      "// TODO: implement the server",
      "```",
      "```js:server.js",
      "console.log('again');",
      "```",
      "Install: npm install. Run: npm start. Test: npm test.",
    ].join("\n");
    const result = verifyAnswer({ answer, evidence: [], sources: [], failedTools: [], requireFiles: true });
    expect(result.ok).toBe(false);
    const problems = result.problems.join(" ");
    expect(problems).toContain("placeholder");
    expect(problems).toContain("more than once");
    expect(problems).toContain("not valid JSON");
  });

  it("fails a relative import whose file was never delivered", () => {
    const answer = [
      "```json:package.json",
      '{"name":"app","main":"server.js","scripts":{"start":"node server.js"}}',
      "```",
      "```js:server.js",
      "import { shipments } from './routes/shipments.js';",
      "console.log(shipments);",
      "```",
      "```md:README.md",
      "# App. Install: npm install. Run: npm start. Test: npm test.",
      "```",
    ].join("\n");
    const result = verifyAnswer({ answer, evidence: [], sources: [], failedTools: [], requireFiles: true });
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toContain("routes/shipments.js");
  });
});

describe("verifier entrypoint and README gap", () => {
  it("fails three config files with no app code and no README", () => {
    const answer = [
      "```json:package.json",
      '{"name":"app","scripts":{"start":"node server.js"}}',
      "```",
      "```text:.env.example",
      "PORT=3000",
      "```",
      "```sql:db/schema.sql",
      "CREATE TABLE shipments (id INTEGER PRIMARY KEY);",
      "```",
      "Install: npm install. Run: npm start. Test: npm test.",
    ].join("\n");
    const result = verifyAnswer({ answer, evidence: [], sources: [], failedTools: [], requireFiles: true });
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toContain("no application code");
    expect(result.problems.join(" ")).toContain("no README");
  });
});

describe("verifier module README instruction", () => {
  it("fails open index.html directly when browser modules are delivered", () => {
    const answer = [
      "```html:index.html",
      '<script type="module" src="app.js"></script><main>App</main>',
      "```",
      "```js:app.js",
      "import { rows } from './data.js'; console.log(rows);",
      "```",
      "```js:data.js",
      "export const rows = [];",
      "```",
      "```md:README.md",
      "# App. Open index.html in your browser. Test by checking the page.",
      "```",
    ].join("\n");
    const result = verifyAnswer({ answer, evidence: [], sources: [], failedTools: [], requireFiles: true });
    expect(result.ok).toBe(false);
    expect(result.problems.join(" ")).toContain("local server");
    expect(result.problems.join(" ")).toContain("python3 -m http.server 8000");
  });
});
