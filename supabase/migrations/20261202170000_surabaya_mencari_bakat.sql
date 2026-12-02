BEGIN;

WITH new_event AS (
  INSERT INTO public.events (
    title, description, status, start_at, end_at, vote_price, is_demo
  )
  SELECT
    'Surabaya Mencari Bakat',
    'Ajang pencarian bakat dari Surabaya. Pilih dan dukung peserta favoritmu.',
    'active',
    NULL,
    '2026-12-30 23:59:59+07'::timestamptz,
    2000,
    false
  WHERE NOT EXISTS (
    SELECT 1
      FROM public.events
     WHERE title = 'Surabaya Mencari Bakat'
  )
  RETURNING id
),
new_category AS (
  INSERT INTO public.categories (event_id, name)
  SELECT id, 'Peserta'
    FROM new_event
  RETURNING id
)
INSERT INTO public.candidates (category_id, number, name, description)
SELECT category.id, candidate.number, candidate.name, 'Peserta Surabaya Mencari Bakat.'
  FROM new_category category
 CROSS JOIN (
   VALUES
     (1, 'Faiz'),
     (2, 'Lyodra'),
     (3, 'Nizam'),
     (4, 'Budi'),
     (5, 'Aan'),
     (6, 'Joy'),
     (7, 'Dony'),
     (8, 'Hana'),
     (9, 'Monic')
 ) AS candidate(number, name);

COMMIT;
