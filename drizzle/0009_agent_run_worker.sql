-- SAMURA background agent worker. Additive and idempotent.
-- Approved by Bolaji Waliu Akande on 20 December 2026.
-- Dedicated agent_run queue table plus agent_run_audit trail, replacing
-- append only usage_record envelopes as the primary run store. The legacy
-- envelopes stay readable during rollout and rollback.
-- Tenant isolation: owner policies key on transaction local app.user_id,
-- set only from a verified session or from the claimed run owner row.
-- Cron discovery: the CRON_SECRET authenticated worker route sets
-- transaction local app.cron=1. That flag grants SELECT and UPDATE on
-- agent_run only, so the worker can find and atomically claim queued,
-- retry due, or heartbeat stale runs across users. It grants nothing on
-- audit rows or any other user table. Execution then runs owner scoped.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'samura_runtime') THEN
    CREATE ROLE samura_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.agent_run (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  goal text NOT NULL,
  state varchar(24) NOT NULL,
  attempt integer NOT NULL DEFAULT 1,
  envelope jsonb NOT NULL,
  claim_token uuid,
  claimed_at timestamptz,
  heartbeat_at timestamptz NOT NULL DEFAULT now(),
  next_retry_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_run_state_check CHECK (state IN (
    'queued','planning','executing','verifying','correcting',
    'blocked','needs_approval','delivered','failed'
  )),
  CONSTRAINT agent_run_attempt_check CHECK (attempt BETWEEN 1 AND 3),
  CONSTRAINT agent_run_goal_check CHECK (length(trim(goal)) BETWEEN 3 AND 2000)
);

CREATE TABLE IF NOT EXISTS public.agent_run_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES public.agent_run(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  event varchar(48) NOT NULL,
  state varchar(24) NOT NULL,
  actor varchar(24) NOT NULL,
  detail text NOT NULL DEFAULT '',
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_run_audit_actor_check CHECK (actor IN ('owner','worker','cron','system')),
  CONSTRAINT agent_run_audit_state_check CHECK (state IN (
    'queued','planning','executing','verifying','correcting',
    'blocked','needs_approval','delivered','failed'
  ))
);

CREATE INDEX IF NOT EXISTS agent_run_queue_idx
  ON public.agent_run (state, next_retry_at, heartbeat_at, created_at);
CREATE INDEX IF NOT EXISTS agent_run_owner_updated_idx
  ON public.agent_run (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS agent_run_audit_run_created_idx
  ON public.agent_run_audit (run_id, created_at);
CREATE INDEX IF NOT EXISTS agent_run_audit_owner_created_idx
  ON public.agent_run_audit (user_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.agent_run, public.agent_run_audit
  TO samura_runtime;

ALTER TABLE public.agent_run ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_run FORCE ROW LEVEL SECURITY;
ALTER TABLE public.agent_run_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_run_audit FORCE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
    AND policyname='samura_runtime_agent_run_isolation') THEN
    EXECUTE 'CREATE POLICY samura_runtime_agent_run_isolation ON public.agent_run FOR ALL TO samura_runtime USING (user_id = NULLIF(current_setting(''app.user_id'', true), '''')) WITH CHECK (user_id = NULLIF(current_setting(''app.user_id'', true), ''''))';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
    AND policyname='samura_runtime_agent_run_audit_isolation') THEN
    EXECUTE 'CREATE POLICY samura_runtime_agent_run_audit_isolation ON public.agent_run_audit FOR ALL TO samura_runtime USING (user_id = NULLIF(current_setting(''app.user_id'', true), '''') AND EXISTS (SELECT 1 FROM public.agent_run r WHERE r.id = agent_run_audit.run_id AND r.user_id = NULLIF(current_setting(''app.user_id'', true), ''''))) WITH CHECK (user_id = NULLIF(current_setting(''app.user_id'', true), '''') AND EXISTS (SELECT 1 FROM public.agent_run r WHERE r.id = agent_run_audit.run_id AND r.user_id = NULLIF(current_setting(''app.user_id'', true), '''')))';
  END IF;
  -- Cron discovery and claim only. No INSERT, no DELETE, no audit access,
  -- and no access to any other table through this flag.
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
    AND policyname='samura_cron_agent_run_discovery') THEN
    EXECUTE 'CREATE POLICY samura_cron_agent_run_discovery ON public.agent_run FOR SELECT TO samura_runtime USING (NULLIF(current_setting(''app.cron'', true), '''') = ''1'')';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
    AND policyname='samura_cron_agent_run_claim') THEN
    EXECUTE 'CREATE POLICY samura_cron_agent_run_claim ON public.agent_run FOR UPDATE TO samura_runtime USING (NULLIF(current_setting(''app.cron'', true), '''') = ''1'') WITH CHECK (NULLIF(current_setting(''app.cron'', true), '''') = ''1'')';
  END IF;
END $$;
