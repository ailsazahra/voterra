BEGIN;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS poster_url text;

UPDATE public.events
SET
  end_at = '2026-12-20 23:59:00+07'::timestamptz,
  poster_url = '/posters/people-choice-2026.svg'
WHERE title = 'VOTERRA People''s Choice Awards 2026'
  AND status = 'active';

UPDATE public.events
SET poster_url = '/posters/demo-ranking.svg'
WHERE title = 'DEMO - Simulasi Peringkat VOTERRA';

CREATE OR REPLACE FUNCTION public.enforce_vote_event_window()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_status text;
  v_start_at timestamptz;
  v_end_at timestamptz;
BEGIN
  IF NEW.status NOT IN ('pending', 'simulated') THEN
    RETURN NEW;
  END IF;

  SELECT e.status, e.start_at, e.end_at
    INTO v_status, v_start_at, v_end_at
    FROM public.events e
   WHERE e.id = NEW.event_id;

  IF NOT FOUND OR v_status <> 'active' THEN
    RAISE EXCEPTION 'Event tidak sedang aktif.';
  END IF;

  IF v_start_at IS NOT NULL AND now() < v_start_at THEN
    RAISE EXCEPTION 'Voting event belum dimulai.';
  END IF;

  IF v_end_at IS NOT NULL AND now() >= v_end_at THEN
    RAISE EXCEPTION 'Waktu voting event sudah berakhir.';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER vote_payments_event_window
BEFORE INSERT ON public.vote_payments
FOR EACH ROW
EXECUTE FUNCTION public.enforce_vote_event_window();

CREATE OR REPLACE FUNCTION public.cast_vote(
  p_candidate_id uuid,
  p_request_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_event public.events;
  v_credits integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Silakan login terlebih dahulu';
  END IF;

  SELECT e.*
    INTO v_event
    FROM public.candidates c
    JOIN public.categories cat ON cat.id = c.category_id
    JOIN public.events e ON e.id = cat.event_id
   WHERE c.id = p_candidate_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Kandidat tidak ditemukan';
  END IF;

  IF v_event.status <> 'active' THEN
    RAISE EXCEPTION 'Event tidak sedang aktif';
  END IF;

  IF v_event.start_at IS NOT NULL AND now() < v_event.start_at THEN
    RAISE EXCEPTION 'Voting event belum dimulai';
  END IF;

  IF v_event.end_at IS NOT NULL AND now() >= v_event.end_at THEN
    RAISE EXCEPTION 'Waktu voting event sudah berakhir';
  END IF;

  SELECT credits
    INTO v_credits
    FROM public.profiles
   WHERE id = auth.uid()
   FOR UPDATE;

  IF v_credits < 1 THEN
    RAISE EXCEPTION 'Voting credits tidak cukup';
  END IF;

  INSERT INTO public.votes (user_id, candidate_id, event_id, request_id)
  VALUES (auth.uid(), p_candidate_id, v_event.id, p_request_id);

  UPDATE public.profiles
     SET credits = credits - 1
   WHERE id = auth.uid()
  RETURNING credits INTO v_credits;

  RETURN v_credits;
END;
$function$;

WITH new_events AS (
  INSERT INTO public.events (title, description, status, poster_url)
  VALUES
    (
      'DEMO - VOTERRA Rising Star Showcase',
      'Simulasi penghargaan talenta baru dengan kandidat dan jumlah suara fiktif untuk pratinjau peringkat.',
      'closed',
      '/posters/rising-star.svg'
    ),
    (
      'DEMO - VOTERRA Community Impact Awards',
      'Simulasi apresiasi inisiatif komunitas dengan kandidat dan jumlah suara fiktif untuk pratinjau peringkat.',
      'closed',
      '/posters/community-impact.svg'
    )
  RETURNING id, title
),
new_categories AS (
  INSERT INTO public.categories (event_id, name)
  SELECT
    id,
    CASE title
      WHEN 'DEMO - VOTERRA Rising Star Showcase' THEN 'Talenta Favorit'
      ELSE 'Inisiatif Favorit'
    END
  FROM new_events
  RETURNING id, event_id
),
seed_candidates AS (
  SELECT
    category.id AS category_id,
    sample.number,
    sample.name,
    sample.vote_count
  FROM new_categories category
  JOIN new_events event ON event.id = category.event_id
  CROSS JOIN LATERAL (
    VALUES
      ('DEMO - VOTERRA Rising Star Showcase', 1, 'Aruna Lestari', 154),
      ('DEMO - VOTERRA Rising Star Showcase', 2, 'Raka Mahendra', 121),
      ('DEMO - VOTERRA Rising Star Showcase', 3, 'Salsa Kirana', 88),
      ('DEMO - VOTERRA Rising Star Showcase', 4, 'Dio Prasetyo', 52),
      ('DEMO - VOTERRA Rising Star Showcase', 5, 'Maya Anindita', 29),
      ('DEMO - VOTERRA Community Impact Awards', 1, 'Dewi Anindya', 169),
      ('DEMO - VOTERRA Community Impact Awards', 2, 'Farhan Hakim', 132),
      ('DEMO - VOTERRA Community Impact Awards', 3, 'Gita Prameswari', 91),
      ('DEMO - VOTERRA Community Impact Awards', 4, 'Banyu Wicaksono', 60),
      ('DEMO - VOTERRA Community Impact Awards', 5, 'Intan Permata', 37)
  ) AS sample(event_title, number, name, vote_count)
  WHERE sample.event_title = event.title
),
inserted_candidates AS (
  INSERT INTO public.candidates (category_id, number, name, description)
  SELECT
    category_id,
    number,
    name,
    'Kandidat fiktif untuk demonstrasi VOTERRA.'
  FROM seed_candidates
  RETURNING id, category_id, number
)
INSERT INTO public.demo_vote_counts (candidate_id, vote_count)
SELECT inserted.id, seed.vote_count
FROM inserted_candidates inserted
JOIN seed_candidates seed
  ON seed.category_id = inserted.category_id
 AND seed.number = inserted.number;

COMMIT;
