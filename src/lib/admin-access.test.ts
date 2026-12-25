import { describe, expect, it } from "vitest";
import { isAdminEmail, parseAdminEmails } from "./admin-access";

describe("admin access allowlist", () => {
  it("fails closed when SAMURA_ADMIN_EMAILS is unset or empty", () => {
    expect(isAdminEmail("owner@example.com", undefined)).toBe(false);
    expect(isAdminEmail("owner@example.com", "")).toBe(false);
    expect(isAdminEmail(null, "owner@example.com")).toBe(false);
  });
  it("matches case-insensitively and trims entries", () => {
    expect(isAdminEmail("Owner@Example.com", " other@example.com, owner@example.com ")).toBe(true);
    expect(isAdminEmail("stranger@example.com", "owner@example.com")).toBe(false);
  });
  it("deduplicates entries", () => {
    expect(parseAdminEmails("a@example.com,A@example.com,,b@example.com")).toEqual([
      "a@example.com",
      "b@example.com",
    ]);
  });
});
