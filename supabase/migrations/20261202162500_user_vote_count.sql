CREATE OR REPLACE FUNCTION public.get_my_vote_count()
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(sum(payment.vote_count), 0)::bigint
    FROM public.vote_payments payment
   WHERE payment.user_id = auth.uid()
     AND payment.status IN ('paid', 'simulated');
$$;

REVOKE ALL ON FUNCTION public.get_my_vote_count() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_my_vote_count() TO authenticated;
