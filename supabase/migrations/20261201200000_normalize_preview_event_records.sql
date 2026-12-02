BEGIN;

UPDATE public.events
SET
  title = 'Simulasi Peringkat VOTERRA',
  is_demo = true,
  poster_url = '/posters/demo-ranking.svg'
WHERE id = 'fb03f20f-2773-4673-9d32-020a3d18b6e4';

UPDATE public.events
SET
  title = 'VOTERRA Rising Star Showcase',
  description = 'Ajang apresiasi bagi talenta baru yang menghadirkan karya kreatif dan inspiratif. Kandidat serta angka peringkat pada halaman ini merupakan data simulasi; pembayaran dan voting nyata belum tersedia.',
  status = 'active',
  vote_price = 5000,
  poster_url = '/posters/rising-star.svg',
  is_demo = true
WHERE id = '36cf0380-1c8d-434c-89e7-4971a9416fac';

UPDATE public.events
SET
  title = 'VOTERRA Community Impact Awards',
  description = 'Penghargaan untuk inisiatif yang memberi dampak positif bagi komunitas. Kandidat serta angka peringkat pada halaman ini merupakan data simulasi; pembayaran dan voting nyata belum tersedia.',
  status = 'active',
  vote_price = 15000,
  poster_url = '/posters/community-impact.svg',
  is_demo = true
WHERE id = '9d5b41c8-19ef-4e1c-85d5-52cfde6dd75d';

COMMIT;
