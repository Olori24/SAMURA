# Migration 0006 deployment and rollback

Approved by Bolaji on 15 December 2026 as sole current user.

Order: production Vercel build runs scripts/apply-workspace-migration.mjs
before next build. The migration is additive and idempotent, runs in one
transaction under an advisory lock, snapshots public.conversation into
samura_backup_20261215.conversation first, verifies new columns, tables and
RLS policies, and checks user, conversation and message row counts are
unchanged. Any failure rolls back the transaction and fails the build, so the
previous production deployment keeps serving.

Rollback: roll the Vercel production deployment back to the previous READY
deployment. Old code ignores the additive tables and columns, so no database
change is required. Full reversal, only if ever wanted, after rolling back:

DROP TABLE IF EXISTS public.conversation_share, public.scheduled_task,
  public.memory, public.assistant, public.project;
ALTER TABLE public.conversation
  DROP COLUMN IF EXISTS project_id, DROP COLUMN IF EXISTS assistant_id;

The conversation backup snapshot is retained until Bolaji approves dropping
schema samura_backup_20261215.
