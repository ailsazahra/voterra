CREATE OR REPLACE FUNCTION public.cast_vote_for_payment(
  p_user_id uuid,
  p_candidate_id uuid,
  p_request_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_event public.events%ROWTYPE;
  v_credits integer;
BEGIN
  IF p_user_id IS NULL OR p_candidate_id IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'Data pemilih dan pilihan wajib tersedia.';
  END IF;

  SELECT e.*
    INTO v_event
    FROM public.candidates c
    JOIN public.categories cat ON cat.id = c.category_id
    JOIN public.events e ON e.id = cat.event_id
   WHERE c.id = p_candidate_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kandidat tidak ditemukan.';
  END IF;

  IF v_event.status <> 'active' THEN
    RAISE EXCEPTION 'Event tidak sedang aktif.';
  END IF;

  SELECT credits
    INTO v_credits
    FROM public.profiles
   WHERE id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Profil pemilih tidak ditemukan.';
  END IF;

  IF v_credits < 1 THEN
    RAISE EXCEPTION 'Hak suara tidak cukup.';
  END IF;

  INSERT INTO public.votes (user_id, candidate_id, event_id, request_id)
  VALUES (p_user_id, p_candidate_id, v_event.id, p_request_id);

  UPDATE public.profiles
     SET credits = credits - 1
   WHERE id = p_user_id
  RETURNING credits INTO v_credits;

  RETURN v_credits;
END;
$$;

REVOKE ALL ON FUNCTION public.cast_vote_for_payment(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cast_vote_for_payment(uuid, uuid, uuid) TO service_role;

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

  PERFORM public.cast_vote_for_payment(
    p_user_id => v_payment.user_id,
    p_candidate_id => v_payment.candidate_id,
    p_request_id => v_payment.request_id
  );

  RETURN jsonb_build_object('status', 'paid', 'order_id', p_order_id);
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_midtrans_vote_payment(text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_midtrans_vote_payment(text, integer, text) TO service_role;
