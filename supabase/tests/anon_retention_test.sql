-- Check for supabase/migrations/20261218000000_anon_user_retention.sql.
-- Seeds users, asserts who the retention job selects and deletes, then ROLLS BACK.
-- Run against DEV after applying the migration:
--   psql "$DEV_DB_URL" -v ON_ERROR_STOP=1 -f supabase/tests/anon_retention_test.sql
-- Prints "anon retention: OK" or raises.
BEGIN;

INSERT INTO auth.users (id, is_anonymous, created_at, updated_at, last_sign_in_at) VALUES
  -- idle guest: everything 200 days old, resume touched 150 days ago
  ('00000000-0000-4000-8000-000000000001', true,  now() - interval '200 days', now() - interval '200 days', now() - interval '200 days'),
  -- active guest: old account, resume edited 5 days ago
  ('00000000-0000-4000-8000-000000000002', true,  now() - interval '200 days', now() - interval '200 days', now() - interval '200 days'),
  -- returning guest: no resume edits, but a session refreshed yesterday
  ('00000000-0000-4000-8000-000000000003', true,  now() - interval '200 days', now() - interval '200 days', now() - interval '200 days'),
  -- just-upgraded user: old account, is_anonymous flipped yesterday
  ('00000000-0000-4000-8000-000000000004', false, now() - interval '200 days', now() - interval '1 day',    now() - interval '200 days'),
  -- long-idle signed-in user: never a candidate
  ('00000000-0000-4000-8000-000000000005', false, now() - interval '400 days', now() - interval '400 days', now() - interval '400 days');

INSERT INTO public.resumes (user_id, template_id, updated_at, last_accessed_at) VALUES
  ('00000000-0000-4000-8000-000000000001', 'modern', now() - interval '150 days', now() - interval '150 days'),
  ('00000000-0000-4000-8000-000000000002', 'modern', now() - interval '5 days',   now() - interval '5 days'),
  ('00000000-0000-4000-8000-000000000005', 'modern', now() - interval '400 days', now() - interval '400 days');

INSERT INTO auth.sessions (id, user_id, created_at, updated_at) VALUES
  (gen_random_uuid(), '00000000-0000-4000-8000-000000000003', now() - interval '200 days', now() - interval '1 day');

DO $$
DECLARE
  seeded uuid[] := ARRAY(SELECT ('00000000-0000-4000-8000-00000000000' || i)::uuid FROM generate_series(1, 5) i);
  picked uuid[] := ARRAY(SELECT id FROM public.idle_anonymous_user_ids(90) id WHERE id = ANY(seeded) ORDER BY id);
BEGIN
  ASSERT picked = ARRAY['00000000-0000-4000-8000-000000000001'::uuid], format('selected %s', picked);

  BEGIN
    PERFORM public.purge_idle_anonymous_users(7);
    RAISE EXCEPTION 'guard missing: purge(7) ran';
  EXCEPTION WHEN raise_exception THEN
    ASSERT SQLERRM LIKE 'retention_days must be >= 30%', SQLERRM;
  END;

  PERFORM public.purge_idle_anonymous_users(90);
  ASSERT (SELECT array_agg(id ORDER BY id) FROM auth.users WHERE id = ANY(seeded)) = seeded[2:5], 'wrong users deleted';
  ASSERT NOT EXISTS (SELECT 1 FROM public.resumes WHERE user_id = seeded[1]), 'idle guest resume survived';
  ASSERT (SELECT count(*) FROM public.resumes WHERE user_id = ANY(seeded)) = 2, 'other resumes touched';
  RAISE NOTICE 'anon retention: OK';
END $$;

ROLLBACK;
