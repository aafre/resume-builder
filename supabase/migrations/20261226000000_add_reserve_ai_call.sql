-- Atomic daily limits for AI edge functions.
--
-- Counting and then inserting from the edge function lets parallel calls all pass
-- the check. This does both in one transaction behind an advisory lock.
--
-- Returns 'ok' (usage row already inserted), or the first cap that is full:
-- 'user', 'ip' or 'site'. User and IP counts are per function; the site count is
-- every ai_usage row. Caps cover the last 24 hours.

CREATE FUNCTION public.reserve_ai_call(
  p_fn text,
  p_user_id uuid,
  p_ip text,
  p_user_cap int,
  p_ip_cap int,
  p_site_cap int
) RETURNS text
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_since timestamptz := now() - interval '24 hours';
BEGIN
  -- ponytail: one global lock, because the site cap is global. Held for a few
  -- small queries; shard the site counter if calls ever queue on it.
  PERFORM pg_advisory_xact_lock(hashtext('public.reserve_ai_call'));

  -- ponytail: no created_at index, the site cap keeps this table small.
  DELETE FROM public.ai_usage WHERE created_at < now() - interval '7 days';

  IF (SELECT count(*) FROM public.ai_usage
      WHERE fn = p_fn AND user_id = p_user_id AND created_at >= v_since) >= p_user_cap THEN
    RETURN 'user';
  END IF;

  IF p_ip IS NOT NULL AND (SELECT count(*) FROM public.ai_usage
      WHERE fn = p_fn AND ip = p_ip AND created_at >= v_since) >= p_ip_cap THEN
    RETURN 'ip';
  END IF;

  IF (SELECT count(*) FROM public.ai_usage WHERE created_at >= v_since) >= p_site_cap THEN
    RETURN 'site';
  END IF;

  INSERT INTO public.ai_usage (fn, user_id, ip) VALUES (p_fn, p_user_id, p_ip);
  RETURN 'ok';
END;
$$;

REVOKE EXECUTE ON FUNCTION public.reserve_ai_call(text, uuid, text, int, int, int) FROM PUBLIC, anon, authenticated;
GRANT  EXECUTE ON FUNCTION public.reserve_ai_call(text, uuid, text, int, int, int) TO service_role;
