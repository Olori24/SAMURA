# Migration 0009 deployment and rollback

Approved by Bolaji Waliu Akande on 20 December 2026.

What lands: dedicated `agent_run` queue table and `agent_run_audit`
trail, owner row level security on both, cron discovery and claim
policies limited to select and update on `agent_run`, background
worker at `/api/cron/agent-worker` on a daily 18:00 UTC cron (free
Hobby plan limit, verified at preview) plus immediate worker start
after queueing and a 06:00 UTC backstop in the scheduled tasks cron.

Order: production Vercel build runs
`scripts/apply-workspace-migration.mjs` before `next build`. The SQL
is additive and idempotent, runs in one transaction under an advisory
lock, verifies both tables, all four policies and forced row level
security, and checks user, conversation and message row counts are
unchanged. Any failure rolls back and fails the build, so the previous
production deployment keeps serving. Code reads merge the new table
with legacy `usage_record` envelopes and writes fall back to legacy
envelopes before the migration lands, so rollout and rollback are safe.

Worker safety: atomic claim with heartbeat, stale run recovery, retry
backoff capped at 3 attempts, delivered and needs approval runs never
rerun. Write, publish, deploy, delete, spend and external
communication stop at needs approval. Only explicit owner approval
executes one of the four known write types. The worker never executes
gated actions. Cron responses carry run ids and states only.

Rollback: roll the Vercel production deployment back to the previous
READY deployment. Old code ignores the additive tables. Full reversal,
only if ever wanted, after rolling back:

DROP TABLE IF EXISTS public.agent_run_audit, public.agent_run;
