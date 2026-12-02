UPDATE public.events
   SET title = 'Lomba Polisi Cilik Polda Jawa Barat',
       description = 'Lomba Polisi Cilik Polda Jawa Barat. Pelaksanaan 29 Agustus 2026 pukul 08.00 WIB di Monumen Perjuangan Bandung, Jl. Dipatiukur No. 48, Kota Bandung. Kategori lomba: Peraturan Baris-Berbaris (PBB), Pengucapan Tribrata dan Catur Prasetya, Keterampilan Polisi Cilik, Yel-Yel dan Variasi Formasi, serta Pengetahuan Lalu Lintas. Data voting pada event ini masih simulasi.',
       status = 'closed',
       start_at = '2026-08-29 08:00:00+07'::timestamptz,
       end_at = '2026-08-29 23:59:59+07'::timestamptz,
       vote_price = 5000,
       poster_url = '/posters/polisi-cilik-polda-jawa-barat.webp',
       is_demo = true
 WHERE id = 'fb03f20f-2773-4673-9d32-020a3d18b6e4';
