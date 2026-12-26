-- Test for public.reserve_ai_call. Everything is rolled back at the end.
-- Run: psql -v ON_ERROR_STOP=1 -f supabase/tests/reserve_ai_call.sql
BEGIN;

-- The site cap counts every row, so start from an empty table.
DELETE FROM public.ai_usage;

-- Run as the role the edge functions use.
SET LOCAL ROLE service_role;

DO $$
DECLARE
  u1 constant uuid := '00000000-0000-0000-0000-000000000001';
  u2 constant uuid := '00000000-0000-0000-0000-000000000002';
  u3 constant uuid := '00000000-0000-0000-0000-000000000003';
  r text;
BEGIN
  -- ok, and the row is inserted with what was passed in
  r := public.reserve_ai_call('a', u1, '1.1.1.1', 2, 3, 100);
  ASSERT r = 'ok', 'first call: ' || r;
  ASSERT (SELECT count(*) FROM public.ai_usage
          WHERE fn = 'a' AND user_id = u1 AND ip = '1.1.1.1') = 1, 'ok must insert the row';

  -- user cap; a refused call inserts nothing
  r := public.reserve_ai_call('a', u1, '1.1.1.1', 2, 3, 100);
  ASSERT r = 'ok', 'second call: ' || r;
  r := public.reserve_ai_call('a', u1, '9.9.9.9', 2, 3, 100);
  ASSERT r = 'user', 'user cap: ' || r;
  ASSERT (SELECT count(*) FROM public.ai_usage) = 2, 'a refused call must not insert';

  -- user count is per function
  r := public.reserve_ai_call('b', u1, '9.9.9.9', 2, 3, 100);
  ASSERT r = 'ok', 'user cap is per fn: ' || r;

  -- ip cap, across users
  r := public.reserve_ai_call('a', u2, '1.1.1.1', 2, 3, 100);
  ASSERT r = 'ok', 'third call from ip: ' || r;
  r := public.reserve_ai_call('a', u3, '1.1.1.1', 2, 3, 100);
  ASSERT r = 'ip', 'ip cap: ' || r;

  -- ip count is per function
  r := public.reserve_ai_call('b', u3, '1.1.1.1', 2, 3, 100);
  ASSERT r = 'ok', 'ip cap is per fn: ' || r;

  -- site cap counts every function: 5 rows so far, across 'a' and 'b'
  ASSERT (SELECT count(*) FROM public.ai_usage) = 5, 'expected 5 rows';
  r := public.reserve_ai_call('c', u3, '3.3.3.3', 2, 3, 5);
  ASSERT r = 'site', 'site cap: ' || r;
  r := public.reserve_ai_call('c', u3, '3.3.3.3', 2, 3, 6);
  ASSERT r = 'ok', 'under site cap: ' || r;
END $$;

-- A null IP skips the IP check, even with an IP cap of 0.
DELETE FROM public.ai_usage;
DO $$
DECLARE r text;
BEGIN
  r := public.reserve_ai_call('a', gen_random_uuid(), NULL, 10, 0, 100);
  ASSERT r = 'ok', 'null ip: ' || r;
  r := public.reserve_ai_call('a', gen_random_uuid(), '1.1.1.1', 10, 0, 100);
  ASSERT r = 'ip', 'ip cap 0 with an ip: ' || r;
END $$;

-- 24h edge: a row just inside counts, a row just outside does not.
-- now() is fixed for the whole transaction, so these offsets are exact.
DELETE FROM public.ai_usage;
INSERT INTO public.ai_usage (fn, user_id, ip, created_at) VALUES
  ('a', '00000000-0000-0000-0000-000000000001', '1.1.1.1', now() - interval '24 hours 1 second'),
  ('a', '00000000-0000-0000-0000-000000000002', '2.2.2.2', now() - interval '23 hours 59 minutes 59 seconds');
DO $$
DECLARE
  u1 constant uuid := '00000000-0000-0000-0000-000000000001';
  u2 constant uuid := '00000000-0000-0000-0000-000000000002';
  u3 constant uuid := '00000000-0000-0000-0000-000000000003';
  r text;
BEGIN
  r := public.reserve_ai_call('a', u2, NULL, 1, 9, 100);
  ASSERT r = 'user', 'user row inside 24h must count: ' || r;
  r := public.reserve_ai_call('a', u3, '2.2.2.2', 9, 1, 100);
  ASSERT r = 'ip', 'ip row inside 24h must count: ' || r;
  r := public.reserve_ai_call('a', u3, NULL, 9, 9, 1);
  ASSERT r = 'site', 'site row inside 24h must count: ' || r;
  -- only the inside row counts toward the site cap of 2
  r := public.reserve_ai_call('a', u1, '1.1.1.1', 1, 1, 2);
  ASSERT r = 'ok', 'rows older than 24h must not count: ' || r;
END $$;

-- Purge: rows older than 7 days go, newer ones stay, even when the call is refused.
DELETE FROM public.ai_usage;
INSERT INTO public.ai_usage (fn, created_at) VALUES
  ('old', now() - interval '7 days 1 second'),
  ('kept', now() - interval '6 days 23 hours');
DO $$
DECLARE r text;
BEGIN
  r := public.reserve_ai_call('a', gen_random_uuid(), NULL, 0, 9, 100);
  ASSERT r = 'user', 'user cap 0: ' || r;
  ASSERT NOT EXISTS (SELECT 1 FROM public.ai_usage WHERE fn = 'old'), 'old row must be purged';
  ASSERT EXISTS (SELECT 1 FROM public.ai_usage WHERE fn = 'kept'), '6 day old row must stay';
END $$;

-- Browser roles cannot execute it.
RESET ROLE;
DO $$
DECLARE role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    EXECUTE format('SET LOCAL ROLE %I', role_name);
    BEGIN
      PERFORM public.reserve_ai_call('a', gen_random_uuid(), NULL, 10, 20, 100);
      RAISE EXCEPTION '% can execute reserve_ai_call', role_name;
    EXCEPTION WHEN insufficient_privilege THEN
      -- expected; the message check rules out a table-permission error
      ASSERT SQLERRM LIKE '%function reserve_ai_call%', role_name || ': ' || SQLERRM;
    END;
    RESET ROLE;
  END LOOP;
END $$;

ROLLBACK;
