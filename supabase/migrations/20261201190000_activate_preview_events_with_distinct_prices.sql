BEGIN;

ALTER TABLE public.events
  ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;

UPDATE public.events
SET is_demo = true
WHERE title IN (
  'DEMO - Simulasi Peringkat VOTERRA',
  'DEMO - VOTERRA Rising Star Showcase',
  'DEMO - VOTERRA Community Impact Awards'
);

UPDATE public.events
SET
  title = 'VOTERRA Rising Star Showcase',
  description = 'Ajang apresiasi bagi talenta baru yang menghadirkan karya kreatif dan inspiratif. Kandidat serta angka peringkat pada halaman ini merupakan data simulasi; pembayaran dan voting nyata belum tersedia.',
  status = 'active',
  vote_price = 5000,
  is_demo = true
WHERE title = 'DEMO - VOTERRA Rising Star Showcase';

UPDATE public.events
SET
  title = 'VOTERRA Community Impact Awards',
  description = 'Penghargaan untuk inisiatif yang memberi dampak positif bagi komunitas. Kandidat serta angka peringkat pada halaman ini merupakan data simulasi; pembayaran dan voting nyata belum tersedia.',
  status = 'active',
  vote_price = 15000,
  is_demo = true
WHERE title = 'DEMO - VOTERRA Community Impact Awards';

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
  v_is_demo boolean;
BEGIN
  IF NEW.status NOT IN ('pending', 'simulated') THEN
    RETURN NEW;
  END IF;

  SELECT e.status, e.start_at, e.end_at, e.is_demo
    INTO v_status, v_start_at, v_end_at, v_is_demo
    FROM public.events e
   WHERE e.id = NEW.event_id;

  IF NOT FOUND OR v_status <> 'active' THEN
    RAISE EXCEPTION 'Event tidak sedang aktif.';
  END IF;

  IF v_is_demo THEN
    RAISE EXCEPTION 'Event pratinjau menggunakan data simulasi dan tidak menerima pembayaran.';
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

CREATE OR REPLACE FUNCTION public.prevent_votes_on_preview_events()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM public.events e
     WHERE e.id = NEW.event_id
       AND e.is_demo
  ) THEN
    RAISE EXCEPTION 'Event pratinjau menggunakan data simulasi dan tidak menerima suara nyata.';
  END IF;

  RETURN NEW;
END;
$function$;

CREATE TRIGGER votes_prevent_preview_event_votes
BEFORE INSERT ON public.votes
FOR EACH ROW
EXECUTE FUNCTION public.prevent_votes_on_preview_events();

COMMIT;
