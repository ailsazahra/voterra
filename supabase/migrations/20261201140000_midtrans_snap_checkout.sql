ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS vote_price integer;

UPDATE public.events
   SET vote_price = 10000
 WHERE vote_price IS NULL OR vote_price < 1;

ALTER TABLE public.events
  ALTER COLUMN vote_price SET DEFAULT 10000,
  ALTER COLUMN vote_price SET NOT NULL;

ALTER TABLE public.events
  DROP CONSTRAINT IF EXISTS events_vote_price_nonnegative;

ALTER TABLE public.events
  ADD CONSTRAINT events_vote_price_nonnegative
  CHECK (vote_price >= 1);

CREATE TABLE IF NOT EXISTS public.vote_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_id uuid NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  candidate_id uuid NOT NULL REFERENCES public.candidates(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  amount_idr integer NOT NULL CHECK (amount_idr > 0),
  status text NOT NULL DEFAULT 'pending',
  order_id text,
  payment_provider text NOT NULL DEFAULT 'midtrans',
  snap_token text,
  checkout_url text,
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (user_id, request_id)
);

ALTER TABLE public.vote_payments
  ADD COLUMN IF NOT EXISTS order_id text,
  ADD COLUMN IF NOT EXISTS payment_provider text NOT NULL DEFAULT 'midtrans',
  ADD COLUMN IF NOT EXISTS snap_token text,
  ADD COLUMN IF NOT EXISTS checkout_url text,
  ADD COLUMN IF NOT EXISTS failure_reason text,
  ADD COLUMN IF NOT EXISTS completed_at timestamptz;

ALTER TABLE public.vote_payments
  DROP CONSTRAINT IF EXISTS vote_payments_status_check;

ALTER TABLE public.vote_payments
  ADD CONSTRAINT vote_payments_status_check
  CHECK (status IN ('pending', 'paid', 'failed', 'simulated'));

CREATE UNIQUE INDEX IF NOT EXISTS vote_payments_order_id_key
  ON public.vote_payments (order_id)
  WHERE order_id IS NOT NULL;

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

GRANT SELECT ON public.vote_payments TO authenticated;

DROP FUNCTION IF EXISTS public.simulate_paid_vote(uuid, uuid);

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

CREATE OR REPLACE FUNCTION public.prepare_midtrans_vote_payment(
  p_user_id uuid,
  p_candidate_id uuid,
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event_id uuid;
  v_event_title text;
  v_candidate_name text;
  v_price integer;
  v_order_id text := 'VTR-' || replace(gen_random_uuid()::text, '-', '');
  v_payment public.vote_payments%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'Data pengguna dan request wajib tersedia.';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.profiles
     WHERE id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Profil pemilih tidak ditemukan.';
  END IF;

  SELECT e.id, e.title, e.vote_price, c.name
    INTO v_event_id, v_event_title, v_price, v_candidate_name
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
    user_id, event_id, candidate_id, request_id, amount_idr, status, order_id
  )
  VALUES (
    p_user_id, v_event_id, p_candidate_id, p_request_id, v_price, 'pending', v_order_id
  )
  ON CONFLICT (user_id, request_id) DO NOTHING
  RETURNING * INTO v_payment;

  IF v_payment.id IS NULL THEN
    SELECT *
      INTO v_payment
      FROM public.vote_payments
     WHERE user_id = p_user_id
       AND request_id = p_request_id;

    IF v_payment.candidate_id <> p_candidate_id
       OR v_payment.event_id <> v_event_id
       OR v_payment.amount_idr <> v_price THEN
      RAISE EXCEPTION 'Request pembayaran sudah digunakan untuk pilihan lain.';
    END IF;
  END IF;

  RETURN jsonb_build_object(
    'id', v_payment.id,
    'order_id', v_payment.order_id,
    'status', v_payment.status,
    'amount_idr', v_payment.amount_idr,
    'event_title', v_event_title,
    'candidate_name', v_candidate_name,
    'checkout_url', v_payment.checkout_url,
    'snap_token', v_payment.snap_token
  );
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_midtrans_vote_payment(uuid, uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prepare_midtrans_vote_payment(uuid, uuid, uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.finalize_midtrans_vote_payment(
  p_order_id text,
  p_amount_idr integer,
  p_result text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_payment public.vote_payments%ROWTYPE;
BEGIN
  SELECT *
    INTO v_payment
    FROM public.vote_payments
   WHERE order_id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order pembayaran tidak ditemukan.';
  END IF;

  IF v_payment.amount_idr <> p_amount_idr THEN
    RAISE EXCEPTION 'Nominal pembayaran tidak sesuai.';
  END IF;

  IF p_result = 'failed' THEN
    UPDATE public.vote_payments
       SET status = 'failed'
     WHERE id = v_payment.id
       AND status = 'pending';

    RETURN jsonb_build_object('status', 'failed', 'order_id', p_order_id);
  END IF;

  IF p_result <> 'paid' THEN
    RAISE EXCEPTION 'Status pembayaran tidak valid.';
  END IF;

  IF v_payment.status = 'paid' THEN
    RETURN jsonb_build_object('status', 'already_paid', 'order_id', p_order_id);
  END IF;

  IF v_payment.status NOT IN ('pending', 'failed') THEN
    RAISE EXCEPTION 'Order ini tidak dapat diselesaikan.';
  END IF;

  UPDATE public.vote_payments
     SET status = 'paid',
         completed_at = now(),
         failure_reason = NULL
   WHERE id = v_payment.id;

  UPDATE public.profiles
     SET credits = credits + 1
   WHERE id = v_payment.user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil pemilih tidak ditemukan.';
  END IF;

  PERFORM public.cast_vote(
    p_candidate_id => v_payment.candidate_id,
    p_request_id => v_payment.request_id
  );

  RETURN jsonb_build_object('status', 'paid', 'order_id', p_order_id);
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_midtrans_vote_payment(text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_midtrans_vote_payment(text, integer, text) TO service_role;
