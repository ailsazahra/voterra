BEGIN;

UPDATE public.events
SET end_at = '2026-12-19 23:59:00+07'::timestamptz
WHERE id IN (
  '36cf0380-1c8d-434c-89e7-4971a9416fac',
  '9d5b41c8-19ef-4e1c-85d5-52cfde6dd75d'
)
  AND status = 'active';

COMMIT;
