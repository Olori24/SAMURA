-- Projects, memory, assistants, scheduled-task records and revocable shares.
-- Additive. Scheduled tasks are records only until a runner is approved.
-- Idempotent: safe to re-run on every production build.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'samura_runtime') THEN
    CREATE ROLE samura_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
END $$;
GRANT USAGE ON SCHEMA public TO samura_runtime;
CREATE TABLE IF NOT EXISTS public.project (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  name varchar(120) NOT NULL,
  description text NOT NULL DEFAULT '',
  instructions text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT project_name_check CHECK (length(trim(name)) BETWEEN 1 AND 120)
);
CREATE TABLE IF NOT EXISTS public.assistant (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  name varchar(120) NOT NULL,
  description text NOT NULL DEFAULT '',
  instructions text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assistant_name_check CHECK (length(trim(name)) BETWEEN 1 AND 120)
);
ALTER TABLE public.conversation ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES public.project(id) ON DELETE SET NULL;
ALTER TABLE public.conversation ADD COLUMN IF NOT EXISTS assistant_id uuid REFERENCES public.assistant(id) ON DELETE SET NULL;
CREATE TABLE IF NOT EXISTS public.memory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  content text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT memory_content_check CHECK (length(trim(content)) BETWEEN 1 AND 2000)
);
CREATE TABLE IF NOT EXISTS public.scheduled_task (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  title varchar(160) NOT NULL,
  prompt text NOT NULL,
  interval_minutes integer NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  next_run_at timestamptz NOT NULL,
  last_run_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT scheduled_task_interval_check CHECK (interval_minutes BETWEEN 15 AND 43200),
  CONSTRAINT scheduled_task_title_check CHECK (length(trim(title)) BETWEEN 1 AND 160)
);
CREATE TABLE IF NOT EXISTS public.conversation_share (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversation(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public."user"(id) ON DELETE CASCADE,
  token_hash varchar(64) NOT NULL UNIQUE,
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conversation_share_token_check CHECK (length(token_hash) = 64)
);
CREATE INDEX IF NOT EXISTS project_owner_updated_idx ON public.project (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS assistant_owner_updated_idx ON public.assistant (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS memory_owner_updated_idx ON public.memory (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS scheduled_task_owner_next_idx ON public.scheduled_task (user_id, next_run_at);
CREATE INDEX IF NOT EXISTS conversation_share_owner_idx ON public.conversation_share (user_id, conversation_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project, public.assistant, public.memory, public.scheduled_task, public.conversation_share TO samura_runtime;
-- Owner isolation. Public share reads run as samura_runtime with a
-- transaction-local hashed-token setting; policies below expose only the
-- one shared conversation and its messages, never anonymous table access.
ALTER TABLE public.project ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project FORCE ROW LEVEL SECURITY;
ALTER TABLE public.assistant ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assistant FORCE ROW LEVEL SECURITY;
ALTER TABLE public.memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.memory FORCE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_task ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_task FORCE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_share ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_share FORCE ROW LEVEL SECURITY;
DO $$ BEGIN
  EXECUTE 'CREATE POLICY samura_runtime_project_isolation ON public.project FOR ALL TO samura_runtime USING (user_id = NULLIF(current_setting(''app.user_id'', true), '''')) WITH CHECK (user_id = NULLIF(current_setting(''app.user_id'', true), ''''))';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  EXECUTE 'CREATE POLICY samura_runtime_assistant_isolation ON public.assistant FOR ALL TO samura_runtime USING (user_id = NULLIF(current_setting(''app.user_id'', true), '''')) WITH CHECK (user_id = NULLIF(current_setting(''app.user_id'', true), ''''))';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  EXECUTE 'CREATE POLICY samura_runtime_memory_isolation ON public.memory FOR ALL TO samura_runtime USING (user_id = NULLIF(current_setting(''app.user_id'', true), '''')) WITH CHECK (user_id = NULLIF(current_setting(''app.user_id'', true), ''''))';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  EXECUTE 'CREATE POLICY samura_runtime_scheduled_task_isolation ON public.scheduled_task FOR ALL TO samura_runtime USING (user_id = NULLIF(current_setting(''app.user_id'', true), '''')) WITH CHECK (user_id = NULLIF(current_setting(''app.user_id'', true), ''''))';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  EXECUTE 'CREATE POLICY samura_runtime_conversation_share_isolation ON public.conversation_share FOR ALL TO samura_runtime USING (user_id = NULLIF(current_setting(''app.user_id'', true), '''')) WITH CHECK (user_id = NULLIF(current_setting(''app.user_id'', true), ''''))';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  EXECUTE 'CREATE POLICY samura_runtime_share_token_read ON public.conversation_share
  FOR SELECT TO samura_runtime
  USING (token_hash = NULLIF(current_setting(''app.share_token_hash'', true), '''')
    AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > now()))';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  EXECUTE 'CREATE POLICY samura_runtime_shared_conversation_read ON public.conversation
  FOR SELECT TO samura_runtime
  USING (EXISTS (SELECT 1 FROM public.conversation_share s
    WHERE s.conversation_id = conversation.id
      AND s.token_hash = NULLIF(current_setting(''app.share_token_hash'', true), '''')
      AND s.revoked_at IS NULL AND (s.expires_at IS NULL OR s.expires_at > now())))';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  EXECUTE 'CREATE POLICY samura_runtime_shared_message_read ON public.message
  FOR SELECT TO samura_runtime
  USING (EXISTS (SELECT 1 FROM public.conversation_share s
    WHERE s.conversation_id = message.conversation_id
      AND s.token_hash = NULLIF(current_setting(''app.share_token_hash'', true), '''')
      AND s.revoked_at IS NULL AND (s.expires_at IS NULL OR s.expires_at > now())))';
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
