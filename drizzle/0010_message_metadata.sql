-- Persist assistant model metadata so it survives reload (25 Dec 2026).
ALTER TABLE public.message ADD COLUMN IF NOT EXISTS model varchar(120);
ALTER TABLE public.message ADD COLUMN IF NOT EXISTS provider varchar(48);
ALTER TABLE public.message ADD COLUMN IF NOT EXISTS elapsed_ms integer;
ALTER TABLE public.message ADD COLUMN IF NOT EXISTS first_token_ms integer;
