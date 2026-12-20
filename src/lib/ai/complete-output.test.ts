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
