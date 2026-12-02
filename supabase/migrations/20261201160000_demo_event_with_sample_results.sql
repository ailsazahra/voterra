BEGIN;

CREATE TABLE public.demo_vote_counts (
  candidate_id uuid PRIMARY KEY REFERENCES public.candidates(id) ON DELETE CASCADE,
  vote_count integer NOT NULL CHECK (vote_count > 0)
);

ALTER TABLE public.demo_vote_counts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.demo_vote_counts FROM PUBLIC, anon, authenticated;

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
    count(v.id) + COALESCE(dvc.vote_count, 0)::bigint AS total_votes
  FROM categories cat
  JOIN candidates c ON c.category_id = cat.id
  LEFT JOIN votes v ON v.candidate_id = c.id
  LEFT JOIN demo_vote_counts dvc ON dvc.candidate_id = c.id
  WHERE cat.event_id = p_event_id
  GROUP BY c.id, c.name, c.number, cat.id, cat.name, dvc.vote_count
  ORDER BY cat.name, count(v.id) + COALESCE(dvc.vote_count, 0)::bigint DESC
$function$;

WITH demo_event AS (
  INSERT INTO public.events (title, description, status)
  VALUES (
    'DEMO - Simulasi Peringkat VOTERRA',
    'Event contoh dengan data dan jumlah suara fiktif untuk melihat tampilan peringkat. Data ini bukan hasil pemilihan nyata.',
    'closed'
  )
  RETURNING id
),
demo_category AS (
  INSERT INTO public.categories (event_id, name)
  SELECT id, 'Pilihan Favorit'
  FROM demo_event
  RETURNING id
),
demo_candidates AS (
  INSERT INTO public.candidates (category_id, number, name, description)
  SELECT
    demo_category.id,
    sample.number,
    sample.name,
    'Kandidat fiktif untuk demonstrasi VOTERRA.'
  FROM demo_category
  CROSS JOIN (
    VALUES
      (1, 'Alya Pratama'),
      (2, 'Bima Santoso'),
      (3, 'Citra Maharani'),
      (4, 'Daffa Wijaya'),
      (5, 'Nadia Putri')
  ) AS sample(number, name)
  RETURNING id, number
)
INSERT INTO public.demo_vote_counts (candidate_id, vote_count)
SELECT
  id,
  CASE number
    WHEN 1 THEN 128
    WHEN 2 THEN 96
    WHEN 3 THEN 73
    WHEN 4 THEN 41
    ELSE 24
  END
FROM demo_candidates;

COMMIT;
