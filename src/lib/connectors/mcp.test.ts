import { describe, expect, it } from "vitest";
import { validateMcpUrl } from "./mcp";
describe("MCP URL validation", () => {
  it("accepts public https", () => { expect(validateMcpUrl("https://example.com/mcp").hostname).toBe("example.com"); });
  it("rejects http and private hosts", () => {
    expect(() => validateMcpUrl("http://example.com/mcp")).toThrow();
    expect(() => validateMcpUrl("https://localhost/mcp")).toThrow();
    expect(() => validateMcpUrl("https://192.168.1.1/mcp")).toThrow();
    expect(() => validateMcpUrl("https://10.0.0.5/mcp")).toThrow();
  });
});
