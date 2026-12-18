-- FormJoe: wipe ALL data and keep the schema. Irreversible. Run once, by hand or through a
-- migration tool (which wraps it in one transaction); never part of the normal migration chain.
-- Every venue-owned table references tenants (on delete cascade), so truncating tenants with
-- CASCADE empties them all. Sign-in accounts (auth.users) are kept.
-- Uploaded photos (storage bucket 'catalog-media') cannot be deleted with SQL on Supabase:
-- remove them with the Storage API (list the bucket, then remove every path).
truncate public.tenants restart identity cascade;
do $$
begin
  if to_regclass('public.profiles') is not null then
    execute 'truncate public.profiles cascade';
  end if;
end $$;
