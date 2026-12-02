BEGIN;

DELETE FROM public.demo_vote_counts dvc
USING public.candidates c, public.categories cat
WHERE dvc.candidate_id = c.id
  AND c.category_id = cat.id
  AND cat.event_id IN (
    '36cf0380-1c8d-434c-89e7-4971a9416fac',
    '9d5b41c8-19ef-4e1c-85d5-52cfde6dd75d'
  );

UPDATE public.events
SET
  description = 'Pilih talenta baru favoritmu dalam ajang VOTERRA Rising Star Showcase. Peringkat bertambah berdasarkan suara yang tercatat setelah pembayaran terverifikasi.',
  status = 'active',
  vote_price = 5000,
  is_demo = false
WHERE id = '36cf0380-1c8d-434c-89e7-4971a9416fac';

UPDATE public.events
SET
  description = 'Dukung inisiatif komunitas pilihanmu dalam VOTERRA Community Impact Awards. Peringkat bertambah berdasarkan suara yang tercatat setelah pembayaran terverifikasi.',
  status = 'active',
  vote_price = 15000,
  is_demo = false
WHERE id = '9d5b41c8-19ef-4e1c-85d5-52cfde6dd75d';

COMMIT;
