-- Photos: a person's own profile photo, and an optional photo on a plan they host.
-- Empty means the preset: the coloured initial for people, the category photo for plans.
-- Only links into MOVE!'s own photo storage are accepted, never an outside address.
alter table public.profiles add column photo_url text
  check (photo_url is null or photo_url like 'https://%/storage/v1/object/public/photos/%');
alter table public.plans add column photo_url text
  check (photo_url is null or photo_url like 'https://%/storage/v1/object/public/photos/%');

grant insert (photo_url) on public.profiles to authenticated;
grant update (photo_url) on public.profiles to authenticated;
grant insert (photo_url) on public.plans to authenticated;
