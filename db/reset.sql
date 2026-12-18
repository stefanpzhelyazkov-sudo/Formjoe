-- FormJoe: wipe ALL data and keep the schema. Irreversible. Run by hand, never as a migration.
-- Every venue-owned table references tenants (on delete cascade), so truncating tenants with
-- CASCADE empties them all. Uploaded catalog photos are removed too.
-- Sign-in accounts (auth.users) are kept unless the last block is run as well.
begin;
truncate public.tenants restart identity cascade;
do $$
begin
  if to_regclass('public.profiles') is not null then
    execute 'truncate public.profiles cascade';
  end if;
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    delete from storage.objects where bucket_id = 'catalog-media';
  end if;
end $$;
commit;

-- Optional: also delete every sign-in account (everyone signs up again).
-- delete from auth.users;
