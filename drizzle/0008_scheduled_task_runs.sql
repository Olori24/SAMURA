-- Scheduled-task runner: run history + last status. Idempotent, additive.
ALTER TABLE public.scheduled_task ADD COLUMN IF NOT EXISTS last_status varchar(24);
ALTER TABLE public.scheduled_task ADD COLUMN IF NOT EXISTS last_error text;

CREATE TABLE IF NOT EXISTS public.scheduled_task_run (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES public.scheduled_task(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  status varchar(24) NOT NULL,
  trigger varchar(24) NOT NULL,
  result text,
  error text,
  document_id uuid,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT scheduled_task_run_status_check CHECK (status IN ('running','succeeded','failed')),
  CONSTRAINT scheduled_task_run_trigger_check CHECK (trigger IN ('cron','manual','catchup'))
);
CREATE INDEX IF NOT EXISTS scheduled_task_run_owner_started_idx
  ON public.scheduled_task_run (user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS scheduled_task_run_task_started_idx
  ON public.scheduled_task_run (task_id, started_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.scheduled_task_run TO samura_runtime;
ALTER TABLE public.scheduled_task_run ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_task_run FORCE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
    AND policyname='samura_runtime_scheduled_task_run_isolation') THEN
    EXECUTE 'CREATE POLICY samura_runtime_scheduled_task_run_isolation ON public.scheduled_task_run FOR ALL TO samura_runtime USING (user_id = NULLIF(current_setting(''app.user_id'', true), '''')) WITH CHECK (user_id = NULLIF(current_setting(''app.user_id'', true), ''''))';
  END IF;
  -- Cron discovery: the authenticated cron runner (CRON_SECRET checked in the
  -- API route) sets app.cron=1 transaction-locally to find due tasks across
  -- users. It may only read/claim scheduled_task rows, never other tables.
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public'
    AND policyname='samura_cron_scheduled_task_discovery') THEN
    EXECUTE 'CREATE POLICY samura_cron_scheduled_task_discovery ON public.scheduled_task FOR SELECT TO samura_runtime USING (NULLIF(current_setting(''app.cron'', true), '''') = ''1'')';
  END IF;
END $$;
