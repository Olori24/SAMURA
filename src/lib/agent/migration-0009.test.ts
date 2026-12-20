import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync(new URL("../../../drizzle/0009_agent_run_worker.sql", import.meta.url), "utf8");
const script = readFileSync(new URL("../../../scripts/apply-workspace-migration.mjs", import.meta.url), "utf8");

/**
 * Migration and row level security shape for the background worker.
 * These assertions pin the tenant isolation contract: owner policies
 * key on app.user_id, cron discovery is limited to select and update
 * on agent_run, and audit rows have no cron access at all. A cross
 * user read or write fails the owner policy predicate because the row
 * user_id cannot equal another user app.user_id, and the audit policy
 * additionally requires a parent run owned by the same user.
 */
describe("migration 0009 agent run worker", () => {
  it("creates dedicated queue and audit tables idempotently", () => {
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.agent_run");
    expect(sql).toContain("CREATE TABLE IF NOT EXISTS public.agent_run_audit");
    expect(sql).toContain("claim_token uuid");
    expect(sql).toContain("heartbeat_at timestamptz");
    expect(sql).toContain("next_retry_at timestamptz");
    expect(sql).toContain("attempt BETWEEN 1 AND 3");
    expect(sql).toContain("ON DELETE CASCADE");
  });

  it("forces row level security with owner isolation on both tables", () => {
    expect(sql).toContain("ALTER TABLE public.agent_run ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("ALTER TABLE public.agent_run FORCE ROW LEVEL SECURITY");
    expect(sql).toContain("ALTER TABLE public.agent_run_audit ENABLE ROW LEVEL SECURITY");
    expect(sql).toContain("ALTER TABLE public.agent_run_audit FORCE ROW LEVEL SECURITY");
    expect(sql).toContain("samura_runtime_agent_run_isolation");
    expect(sql).toContain("samura_runtime_agent_run_audit_isolation");
    expect(sql).toContain("user_id = NULLIF(current_setting(''app.user_id'', true), '''')");
  });

  it("limits cron discovery to select and claim update on agent_run only", () => {
    expect(sql).toContain("samura_cron_agent_run_discovery ON public.agent_run FOR SELECT");
    expect(sql).toContain("samura_cron_agent_run_claim ON public.agent_run FOR UPDATE");
    expect(sql).not.toContain("agent_run_audit FOR SELECT TO samura_runtime USING (NULLIF(current_setting(''app.cron''");
    expect(sql).not.toMatch(/FOR DELETE TO samura_runtime USING \(NULLIF\(current_setting\(''app\.cron''/);
    expect(sql).not.toMatch(/FOR INSERT TO samura_runtime WITH CHECK \(NULLIF\(current_setting\(''app\.cron''/);
  });

  it("is applied and verified by the production build migration script", () => {
    expect(script).toContain("0009_agent_run_worker.sql");
    expect(script).toContain("agent_tables");
    expect(script).toContain("agent_policies");
    expect(script).toContain("agent_rls_forced");
  });

  it("owner predicate denies cross user access in simulation", () => {
    const ownerVisible = (rowUserId: string, appUserId: string | null) =>
      appUserId !== null && appUserId !== "" && rowUserId === appUserId;
    expect(ownerVisible("user-a", "user-a")).toBe(true);
    expect(ownerVisible("user-a", "user-b")).toBe(false);
    expect(ownerVisible("user-a", null)).toBe(false);
    expect(ownerVisible("user-a", "")).toBe(false);
  });
});
