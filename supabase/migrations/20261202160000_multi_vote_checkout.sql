BEGIN;

ALTER TABLE public.vote_payments
  ADD COLUMN IF NOT EXISTS voter_name text NOT NULL DEFAULT 'Pemilih',
  ADD COLUMN IF NOT EXISTS voter_comment text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS vote_count integer NOT NULL DEFAULT 1;

ALTER TABLE public.votes
  ADD COLUMN IF NOT EXISTS voter_name text NOT NULL DEFAULT 'Pemilih',
  ADD COLUMN IF NOT EXISTS voter_comment text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS vote_count integer NOT NULL DEFAULT 1;

DO $$
BEGIN
  ALTER TABLE public.vote_payments
    ADD CONSTRAINT vote_payments_vote_count_positive CHECK (vote_count > 0),
    ADD CONSTRAINT vote_payments_voter_name_length CHECK (char_length(btrim(voter_name)) BETWEEN 1 AND 100),
    ADD CONSTRAINT vote_payments_voter_comment_length CHECK (char_length(voter_comment) <= 500);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

DO $$
BEGIN
  ALTER TABLE public.votes
    ADD CONSTRAINT votes_vote_count_positive CHECK (vote_count > 0),
    ADD CONSTRAINT votes_voter_name_length CHECK (char_length(btrim(voter_name)) BETWEEN 1 AND 100),
    ADD CONSTRAINT votes_voter_comment_length CHECK (char_length(voter_comment) <= 500);
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.prepare_midtrans_vote_payment(
  p_user_id uuid,
  p_candidate_id uuid,
  p_request_id uuid,
  p_voter_name text,
  p_voter_comment text,
  p_vote_count integer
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
  v_amount bigint;
  v_name text := btrim(p_voter_name);
  v_comment text := COALESCE(p_voter_comment, '');
  v_order_id text := 'VTR-' || replace(gen_random_uuid()::text, '-', '');
  v_payment public.vote_payments%ROWTYPE;
BEGIN
  IF p_user_id IS NULL OR p_request_id IS NULL THEN
    RAISE EXCEPTION 'Data pengguna dan request wajib tersedia.';
  END IF;

  IF v_name IS NULL OR char_length(v_name) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Nama wajib diisi (maksimal 100 karakter).';
  END IF;

  IF char_length(v_comment) > 500 THEN
    RAISE EXCEPTION 'Komentar maksimal 500 karakter.';
  END IF;

  IF p_vote_count IS NULL OR p_vote_count < 1 THEN
    RAISE EXCEPTION 'Jumlah vote minimal 1.';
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
     AND e.status = 'active'
     AND (e.start_at IS NULL OR now() >= e.start_at)
     AND (e.end_at IS NULL OR now() < e.end_at);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kandidat tidak ditemukan atau event tidak aktif.';
  END IF;

  IF v_price IS NULL OR v_price < 1 THEN
    RAISE EXCEPTION 'Harga vote untuk event ini belum diatur.';
  END IF;

  v_amount := v_price::bigint * p_vote_count;
  IF v_amount > 2147483647 THEN
    RAISE EXCEPTION 'Total pembayaran melebihi batas nominal yang didukung.';
  END IF;

  INSERT INTO public.vote_payments (
    user_id, event_id, candidate_id, request_id, amount_idr, status, order_id,
    voter_name, voter_comment, vote_count
  )
  VALUES (
    p_user_id, v_event_id, p_candidate_id, p_request_id, v_amount::integer, 'pending', v_order_id,
    v_name, v_comment, p_vote_count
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
       OR v_payment.amount_idr <> v_amount
       OR v_payment.voter_name <> v_name
       OR v_payment.voter_comment <> v_comment
       OR v_payment.vote_count <> p_vote_count THEN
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
    'voter_name', v_payment.voter_name,
    'voter_comment', v_payment.voter_comment,
    'vote_count', v_payment.vote_count,
    'checkout_url', v_payment.checkout_url,
    'snap_token', v_payment.snap_token
  );
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_midtrans_vote_payment(uuid, uuid, uuid, text, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prepare_midtrans_vote_payment(uuid, uuid, uuid, text, text, integer) TO service_role;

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
  v_event public.events%ROWTYPE;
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

  SELECT e.*
    INTO v_event
    FROM public.events e
    JOIN public.categories cat ON cat.event_id = e.id
    JOIN public.candidates c ON c.category_id = cat.id
   WHERE e.id = v_payment.event_id
     AND c.id = v_payment.candidate_id;

  IF NOT FOUND OR v_event.status <> 'active'
     OR (v_event.start_at IS NOT NULL AND now() < v_event.start_at)
     OR (v_event.end_at IS NOT NULL AND now() >= v_event.end_at) THEN
    RAISE EXCEPTION 'Event tidak lagi menerima vote.';
  END IF;

  UPDATE public.vote_payments
     SET status = 'paid',
         completed_at = now(),
         failure_reason = NULL
   WHERE id = v_payment.id;

  INSERT INTO public.votes (
    user_id, candidate_id, event_id, request_id, vote_count, voter_name, voter_comment
  )
  VALUES (
    v_payment.user_id, v_payment.candidate_id, v_payment.event_id, v_payment.request_id,
    v_payment.vote_count, v_payment.voter_name, v_payment.voter_comment
  );

  RETURN jsonb_build_object('status', 'paid', 'order_id', p_order_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_results(p_event_id uuid)
RETURNS TABLE(
  candidate_id uuid,
  candidate_name text,
  candidate_number integer,
  category_id uuid,
  category_name text,
  total_votes bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT
    c.id,
    c.name,
    c.number,
    cat.id,
    cat.name,
    COALESCE(sum(v.vote_count), 0) + COALESCE(dvc.vote_count, 0)::bigint AS total_votes
  FROM categories cat
  JOIN candidates c ON c.category_id = cat.id
  LEFT JOIN votes v ON v.candidate_id = c.id
  LEFT JOIN demo_vote_counts dvc ON dvc.candidate_id = c.id
  WHERE cat.event_id = p_event_id
  GROUP BY c.id, c.name, c.number, cat.id, cat.name, dvc.vote_count
  ORDER BY cat.name, COALESCE(sum(v.vote_count), 0) + COALESCE(dvc.vote_count, 0)::bigint DESC
$function$;

CREATE OR REPLACE FUNCTION public.get_public_vote_comments(p_event_id uuid)
RETURNS TABLE(
  candidate_name text,
  voter_name text,
  voter_comment text,
  vote_count integer,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $function$
  SELECT c.name, payment.voter_name, payment.voter_comment, payment.vote_count, payment.created_at
    FROM public.vote_payments payment
    JOIN public.candidates c ON c.id = payment.candidate_id
   WHERE payment.event_id = p_event_id
     AND payment.status = 'paid'
     AND btrim(payment.voter_comment) <> ''
   ORDER BY payment.created_at DESC
$function$;

REVOKE ALL ON FUNCTION public.get_public_vote_comments(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_vote_comments(uuid) TO anon, authenticated;

COMMIT;
