import { describe, expect, it } from "vitest";
import { decideUserMapping } from "./user-mapping";

const identity = { clerkUserId: "user_clerk1", email: "bolaji@example.com", emailVerified: true };

describe("decideUserMapping", () => {
  it("uses the already-linked local row", () => {
    expect(
      decideUserMapping(identity, { id: "local-1", email: "old@example.com", clerkUserId: "user_clerk1" }, null),
    ).toEqual({ action: "use-linked", userId: "local-1" });
  });

  it("links an existing account by verified email, preserving its data", () => {
    expect(
      decideUserMapping(identity, null, { id: "local-2", email: "Bolaji@Example.com", clerkUserId: null }),
    ).toEqual({ action: "link-by-email", userId: "local-2" });
  });

  it("never links by unverified email", () => {
    expect(
      decideUserMapping({ ...identity, emailVerified: false }, null, {
        id: "local-2",
        email: "bolaji@example.com",
        clerkUserId: null,
      }),
    ).toEqual({ action: "create" });
  });

  it("never steals a row linked to a different Clerk identity", () => {
    expect(
      decideUserMapping(identity, null, { id: "local-3", email: "bolaji@example.com", clerkUserId: "user_other" }),
    ).toEqual({ action: "create" });
  });

  it("creates a fresh row for a new identity", () => {
    expect(decideUserMapping(identity, null, null)).toEqual({ action: "create" });
  });
});
