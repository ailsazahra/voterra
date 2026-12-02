BEGIN;

UPDATE public.events
   SET vote_price = LEAST(GREATEST(COALESCE(vote_price, 5000), 2000), 10000);

ALTER TABLE public.events
  DROP CONSTRAINT IF EXISTS events_vote_price_nonnegative,
  DROP CONSTRAINT IF EXISTS events_vote_price_range;

ALTER TABLE public.events
  ADD CONSTRAINT events_vote_price_range
  CHECK (vote_price BETWEEN 2000 AND 10000);

CREATE OR REPLACE FUNCTION public.set_event_vote_price(
  p_event_id uuid,
  p_vote_price integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
      FROM public.profiles
     WHERE id = auth.uid()
       AND role = 'admin'
  ) THEN
    RAISE EXCEPTION 'Hanya admin yang dapat mengubah harga event.';
  END IF;

  IF p_vote_price IS NULL OR p_vote_price NOT BETWEEN 2000 AND 10000 THEN
    RAISE EXCEPTION 'Harga per vote harus antara Rp2.000 dan Rp10.000.';
  END IF;

  UPDATE public.events
     SET vote_price = p_vote_price
   WHERE id = p_event_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Event tidak ditemukan.';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.set_event_vote_price(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_event_vote_price(uuid, integer) TO authenticated;

COMMIT;
