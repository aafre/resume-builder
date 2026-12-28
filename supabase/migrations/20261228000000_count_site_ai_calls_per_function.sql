-- Gives each AI function its own site-wide daily limit.
--
-- The site count was every ai_usage row, so a busy resume wizard would have
-- used up the resume review's limit. Now it counts one function's rows, like
-- the user and IP counts. Nothing else changes.

CREATE OR REPLACE FUNCTION public.reserve_ai_call(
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
  -- ponytail: one global lock, held for a few small queries. Lock per p_fn if
  -- calls ever queue on it.
  PERFORM pg_advisory_xact_lock(hashtext('public.reserve_ai_call'));

  -- ponytail: no created_at index, the site caps keep this table small.
  DELETE FROM public.ai_usage WHERE created_at < now() - interval '7 days';

  IF (SELECT count(*) FROM public.ai_usage
      WHERE fn = p_fn AND user_id = p_user_id AND created_at >= v_since) >= p_user_cap THEN
    RETURN 'user';
  END IF;

  IF p_ip IS NOT NULL AND (SELECT count(*) FROM public.ai_usage
      WHERE fn = p_fn AND ip = p_ip AND created_at >= v_since) >= p_ip_cap THEN
    RETURN 'ip';
  END IF;

  IF (SELECT count(*) FROM public.ai_usage
      WHERE fn = p_fn AND created_at >= v_since) >= p_site_cap THEN
    RETURN 'site';
  END IF;

  INSERT INTO public.ai_usage (fn, user_id, ip) VALUES (p_fn, p_user_id, p_ip);
  RETURN 'ok';
END;
$$;
