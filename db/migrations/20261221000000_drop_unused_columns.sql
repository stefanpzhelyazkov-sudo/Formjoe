-- Drop columns the app no longer reads (fees replaced them). Apply only after the code from
-- 20261220000000_fees.sql is published. Idempotent.
alter table public.extras drop constraint if exists extras_percent_check;
alter table public.extras drop constraint if exists extras_added_by_check;
alter table public.extras drop column if exists percent;
alter table public.extras drop column if exists added_by;
alter table public.spaces drop column if exists service_fee_percent;

