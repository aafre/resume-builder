-- Retention for idle anonymous (guest) users.
--
-- The privacy policy (PrivacyPolicy.tsx GUEST_RETENTION_DAYS) promises guest
-- resumes are deleted after N days without activity. This schedules that.
--
-- RETENTION DAYS (N) LIVES IN ONE PLACE: the cron.schedule call at the bottom.
-- Keep it equal to GUEST_RETENTION_DAYS in PrivacyPolicy.tsx.
--
-- What is deleted: the auth.users row of an idle anonymous user. Everything
-- keyed to it goes by ON DELETE CASCADE: resumes -> resume_icons,
-- user_preferences, parsed_resumes, plus Supabase's own auth.identities /
-- sessions / refresh_tokens. (ai_usage has no FK; edge functions purge it at 7d.)
--
-- What is NOT deleted here: files in the resume-icons / resume-thumbnails /
-- resume-pdfs buckets. SQL cannot remove storage files (only the Storage API
-- can), so public.orphaned_storage_objects() lists files whose {user_id}/ folder
-- no longer has a user, and scripts/purge_orphan_storage.py removes them through
-- the Storage API.
--
-- Upgraded users are never selected: linking an identity flips is_anonymous to
-- false, and after a sign-in migration (/api/migrate-anonymous-resumes) the old
-- anonymous uid holds no resumes. Orphaned-but-recoverable data (migration 403,
-- AuthContext ORPHANED_ANON_USER_ID_KEY) is still under the anonymous uid, so
-- support has N days from the user's last activity to restore it.

CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Anonymous users whose most recent activity of any kind is older than N days.
-- greatest() skips NULLs, so a missing signal never makes a user look idle.
CREATE OR REPLACE FUNCTION public.idle_anonymous_user_ids(retention_days int)
RETURNS SETOF uuid
LANGUAGE sql STABLE
SET search_path = ''
AS $$
  SELECT u.id
  FROM auth.users u
  WHERE u.is_anonymous
    AND greatest(
          u.created_at,
          u.updated_at,
          u.last_sign_in_at,
          -- token refresh = a returning visitor, even one who edits nothing
          (SELECT max(greatest(s.updated_at, s.refreshed_at)) FROM auth.sessions s WHERE s.user_id = u.id),
          -- soft-deleted resumes count too: activity is activity
          (SELECT max(greatest(r.updated_at, r.last_accessed_at)) FROM public.resumes r WHERE r.user_id = u.id),
          (SELECT p.updated_at FROM public.user_preferences p WHERE p.user_id = u.id),
          (SELECT max(pr.created_at) FROM public.parsed_resumes pr WHERE pr.user_id = u.id)
        ) < now() - make_interval(days => retention_days)
$$;

CREATE OR REPLACE FUNCTION public.purge_idle_anonymous_users(retention_days int)
RETURNS int
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  deleted int;
BEGIN
  -- A typo here (0, 9) would wipe every guest; refuse anything that short.
  IF retention_days IS NULL OR retention_days < 30 THEN
    RAISE EXCEPTION 'retention_days must be >= 30, got %', retention_days;
  END IF;

  -- ponytail: 1000 users per run bounds lock time; a backlog drains over days.
  DELETE FROM auth.users
  WHERE is_anonymous
    AND id IN (SELECT id FROM public.idle_anonymous_user_ids(retention_days) AS id LIMIT 1000);
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN deleted;
END;
$$;

-- Storage files whose top-level {user_id}/ folder belongs to no user.
-- Only UUID folders are considered, so non-user paths are never touched.
CREATE OR REPLACE FUNCTION public.orphaned_storage_objects()
RETURNS TABLE (bucket_id text, name text)
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT o.bucket_id, o.name
  FROM storage.objects o
  WHERE o.bucket_id IN ('resume-icons', 'resume-thumbnails', 'resume-pdfs')
    AND split_part(o.name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id::text = split_part(o.name, '/', 1))
  LIMIT 1000
$$;

-- These live in the PostgREST-exposed public schema: no client role may call them.
REVOKE EXECUTE ON FUNCTION public.idle_anonymous_user_ids(int) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.purge_idle_anonymous_users(int) FROM PUBLIC, anon, authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.orphaned_storage_objects() FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.orphaned_storage_objects() TO service_role;

-- Daily at 03:17 UTC. N = 90 (owner decision; keep in step with PrivacyPolicy.tsx).
-- cron.schedule upserts by job name, so re-running this migration is safe.
SELECT cron.schedule(
  'purge-idle-anonymous-users',
  '17 3 * * *',
  $$SELECT public.purge_idle_anonymous_users(90)$$
);
