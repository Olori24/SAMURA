// Applies drizzle/0006_workspace_features.sql during production builds only,
// so the additive schema lands before the new code starts serving. The SQL is
// idempotent. Credentials come from the deployment environment and are never
// logged. A failed migration fails the build, leaving the previous
// production deployment serving untouched.
// Rollback: roll the Vercel deployment back first; the additive tables and
// columns are harmless to old code. Full reversal SQL is documented in
// docs/DEPLOYMENT_MIGRATION_0006.md.
import { readFile } from "node:fs/promises";
import { Pool } from "@neondatabase/serverless";

const shouldApply =
  process.env.VERCEL_ENV === "production" ||
  process.env.SAMURA_APPLY_MIGRATION === "1";

if (!shouldApply) {
  console.log("[migration-0006] skipped outside production build");
  process.exit(0);
}

const url =
  process.env.DATABASE_URL_UNPOOLED ??
  process.env.POSTGRES_URL_NON_POOLING ??
  process.env.DATABASE_URL;
if (!url) {
  throw new Error("[migration-0006] no production database URL configured");
}

const sqlTexts = await Promise.all(
  ["0005_user_documents.sql", "0006_workspace_features.sql", "0007_clerk_user_link.sql", "0008_scheduled_task_runs.sql", "0009_agent_run_worker.sql", "0010_message_metadata.sql"].map((name) =>
    readFile(new URL(`../drizzle/${name}`, import.meta.url), "utf8"),
  ),
);
const pool = new Pool({ connectionString: url });
const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("SELECT pg_advisory_xact_lock(2026121506)");
  const required = await client.query(
    `SELECT to_regclass('public."user"') AS users,
            to_regclass('public.conversation') AS conversations,
            to_regclass('public.message') AS messages`,
  );
  const row = required.rows[0];
  if (!row.users || !row.conversations || !row.messages) {
    throw new Error("[migration-0006] required base tables missing; aborting");
  }
  const counts = async () => {
    const r = await client.query(
      `SELECT (SELECT count(*) FROM public."user") AS users,
              (SELECT count(*) FROM public.conversation) AS conversations,
              (SELECT count(*) FROM public.message) AS messages`,
    );
    return r.rows[0];
  };
  const before = await counts();
  // Backup snapshot of the only existing table this migration alters.
  await client.query("CREATE SCHEMA IF NOT EXISTS samura_backup_20261215");
  await client.query(
    `DO $$ BEGIN
       IF to_regclass('samura_backup_20261215.conversation') IS NULL THEN
         CREATE TABLE samura_backup_20261215.conversation AS
           SELECT * FROM public.conversation;
       END IF;
     END $$`,
  );
  for (const sqlText of sqlTexts) await client.query(sqlText);
  const verify = await client.query(
    `SELECT
       (SELECT count(*) FROM information_schema.columns
         WHERE table_schema='public' AND table_name='conversation'
           AND column_name IN ('project_id','assistant_id')) AS new_columns,
       (SELECT count(*) FROM pg_tables WHERE schemaname='public'
           AND tablename IN ('project','assistant','memory','scheduled_task','conversation_share','user_document')) AS new_tables,
       (SELECT count(*) FROM pg_policies WHERE schemaname='public'
           AND policyname LIKE 'samura_runtime_%') AS policies,
       (SELECT count(*) FROM information_schema.columns
         WHERE table_schema='public' AND table_name='user'
           AND column_name='clerk_user_id') AS clerk_column,
       (SELECT count(*) FROM pg_tables WHERE schemaname='public'
           AND tablename='scheduled_task_run') AS run_table,
       (SELECT count(*) FROM pg_tables WHERE schemaname='public'
           AND tablename IN ('agent_run','agent_run_audit')) AS agent_tables,
       (SELECT count(*) FROM pg_policies WHERE schemaname='public'
           AND policyname IN ('samura_runtime_agent_run_isolation',
             'samura_runtime_agent_run_audit_isolation',
             'samura_cron_agent_run_discovery',
             'samura_cron_agent_run_claim')) AS agent_policies,
       (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
           WHERE n.nspname='public' AND c.relname IN ('agent_run','agent_run_audit')
             AND c.relrowsecurity AND c.relforcerowsecurity) AS agent_rls_forced`,
  );
  const v = verify.rows[0];
  if (Number(v.new_columns) !== 2 || Number(v.new_tables) !== 6 || Number(v.policies) < 12 || Number(v.clerk_column) !== 1 || Number(v.run_table) !== 1 || Number(v.agent_tables) !== 2 || Number(v.agent_policies) !== 4 || Number(v.agent_rls_forced) !== 2) {
    throw new Error(`[migration-0006] verification failed: ${JSON.stringify(v)}`);
  }
  const after = await counts();
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    throw new Error("[migration-0006] row counts changed; rolling back");
  }
  await client.query("COMMIT");
  console.log(
    `[migration-0006] applied and verified columns=${v.new_columns} tables=${v.new_tables} policies=${v.policies} agentTables=${v.agent_tables} agentPolicies=${v.agent_policies} agentRlsForced=${v.agent_rls_forced} users=${after.users} conversations=${after.conversations} messages=${after.messages}`,
  );
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  client.release();
  await pool.end();
}
