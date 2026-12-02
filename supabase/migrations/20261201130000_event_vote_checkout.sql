ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS vote_price integer;

DO $$
BEGIN
  ALTER TABLE public.events
    ADD CONSTRAINT events_vote_price_nonnegative
    CHECK (vote_price IS NULL OR vote_price >= 0);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

CREATE TABLE IF NOT EXISTS public.vote_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  candidate_id uuid NOT NULL REFERENCES public.candidates(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  amount_idr integer NOT NULL CHECK (amount_idr > 0),
  status text NOT NULL CHECK (status = 'simulated'),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, request_id)
);

ALTER TABLE public.vote_payments ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  CREATE POLICY vote_payments_select_own
    ON public.vote_payments
    FOR SELECT
    TO authenticated
    USING (user_id = auth.uid());
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.simulate_paid_vote(
  p_candidate_id uuid,
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_event_id uuid;
  v_price integer;
  v_payment_id uuid;
  v_existing public.vote_payments%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Login dibutuhkan untuk melakukan vote.';
  END IF;

  SELECT e.id, e.vote_price
    INTO v_event_id, v_price
    FROM public.candidates c
    JOIN public.categories cat ON cat.id = c.category_id
    JOIN public.events e ON e.id = cat.event_id
   WHERE c.id = p_candidate_id
     AND e.status = 'active';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kandidat tidak ditemukan atau event tidak aktif.';
  END IF;

  IF v_price IS NULL OR v_price < 1 THEN
    RAISE EXCEPTION 'Harga vote untuk event ini belum diatur.';
  END IF;

  INSERT INTO public.vote_payments (
    user_id, event_id, candidate_id, request_id, amount_idr, status
  )
  VALUES (
    v_user_id, v_event_id, p_candidate_id, p_request_id, v_price, 'simulated'
  )
  ON CONFLICT (user_id, request_id) DO NOTHING
  RETURNING id INTO v_payment_id;

  IF v_payment_id IS NULL THEN
    SELECT *
      INTO v_existing
      FROM public.vote_payments
     WHERE user_id = v_user_id
       AND request_id = p_request_id;

    IF v_existing.event_id = v_event_id
       AND v_existing.candidate_id = p_candidate_id
       AND v_existing.amount_idr = v_price THEN
      RETURN jsonb_build_object(
        'status', 'already_processed',
        'payment_id', v_existing.id,
        'amount_idr', v_existing.amount_idr
      );
    END IF;

    RAISE EXCEPTION 'Request pembayaran sudah digunakan.';
  END IF;

  UPDATE public.profiles
     SET credits = credits + 1
   WHERE id = v_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil pemilih tidak ditemukan.';
  END IF;

  PERFORM public.cast_vote(
    p_candidate_id => p_candidate_id,
    p_request_id => p_request_id
  );

  RETURN jsonb_build_object(
    'status', 'simulated',
    'payment_id', v_payment_id,
    'amount_idr', v_price
  );
END;
$$;

REVOKE ALL ON FUNCTION public.simulate_paid_vote(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.simulate_paid_vote(uuid, uuid) TO authenticated;

GRANT SELECT ON public.vote_payments TO authenticated;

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

  IF p_vote_price < 1 THEN
    RAISE EXCEPTION 'Harga per suara minimal Rp1.';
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
