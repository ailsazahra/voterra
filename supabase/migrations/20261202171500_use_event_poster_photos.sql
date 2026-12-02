UPDATE public.events
   SET poster_url = CASE title
     WHEN 'VOTERRA Rising Star Showcase' THEN '/posters/rising-star-photo.jpg'
     WHEN 'VOTERRA Community Impact Awards' THEN '/posters/community-impact-photo.jpg'
   END
 WHERE title IN (
   'VOTERRA Rising Star Showcase',
   'VOTERRA Community Impact Awards'
 );
