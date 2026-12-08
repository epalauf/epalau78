-- Security hardening: storage folder ownership, bucket limits, server-side
-- size limits on creations and usernames, thumbnail_url restriction.
--
-- Run manually in the Supabase dashboard SQL editor (project not linked to CLI).
-- Applied 2026-12-08. Idempotent: safe to re-run.

-- ─── thumbnails bucket ───────────────────────────────────────────────────────
-- Uploads were allowed at any path; restrict to the uploader's own folder.
drop policy if exists "Authenticated users can upload thumbnails" on storage.objects;

drop policy if exists "Users can upload into own thumbnail folder" on storage.objects;
create policy "Users can upload into own thumbnail folder"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'thumbnails'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Replaces 0005's public policy. Public URLs work without a SELECT policy
-- (public bucket); a public SELECT policy only enables listing every user's
-- thumbnails via the storage API.
drop policy if exists "Thumbnails are viewable by everyone" on storage.objects;

-- remove() and upsert need SELECT; scope it to the user's own folder.
drop policy if exists "Users can read own thumbnails" on storage.objects;
create policy "Users can read own thumbnails"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'thumbnails'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ─── user-images bucket ──────────────────────────────────────────────────────
-- The bucket is public, so public URLs work without a SELECT policy. The old
-- "everyone" policy let anyone list every user's folder via the storage API.
drop policy if exists "User images are viewable by everyone" on storage.objects;

drop policy if exists "Users can read own image folder" on storage.objects;
create policy "Users can read own image folder"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'user-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- ─── bucket size / type limits (client compression is not enforcement) ───────
update storage.buckets
  set file_size_limit = 512 * 1024, allowed_mime_types = array['image/jpeg']
  where id = 'thumbnails';

update storage.buckets
  set file_size_limit = 5 * 1024 * 1024, allowed_mime_types = array['image/webp']
  where id = 'user-images';

-- ─── creations limits ────────────────────────────────────────────────────────
-- NOT VALID: enforced on every new insert/update, existing rows are not rechecked.
alter table public.creations drop constraint if exists creations_title_length;
alter table public.creations
  add constraint creations_title_length
  check (char_length(title) between 1 and 60) not valid;

alter table public.creations drop constraint if exists creations_scene_size;
alter table public.creations
  add constraint creations_scene_size
  check (
    octet_length(scene_data::text) <= 1000000
    and jsonb_typeof(scene_data -> 'objects') = 'array'
    and jsonb_array_length(scene_data -> 'objects') <= 2000
  ) not valid;

-- Only allow thumbnails hosted in our own storage, in the owner's folder.
alter table public.creations drop constraint if exists creations_thumbnail_url_own_storage;
alter table public.creations
  add constraint creations_thumbnail_url_own_storage
  check (
    thumbnail_url is null
    or thumbnail_url like 'https://%/storage/v1/object/public/thumbnails/'
                          || user_id::text || '/%'
  ) not valid;

-- ─── usernames ───────────────────────────────────────────────────────────────
-- Same as 0003_profile_user_types' trigger, but always produces a 3–29 char username so the
-- constraint below can never block a signup.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  base_username text;
  chosen_type text;
begin
  base_username := left(
    btrim(coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'username'), ''),
      split_part(new.email, '@', 1)
    )),
    24
  );
  if char_length(base_username) < 3 then
    base_username := 'user-' || substr(new.id::text, 1, 4);
  end if;
  chosen_type := coalesce(
    nullif(new.raw_user_meta_data ->> 'user_type', ''),
    'nature'
  );
  if chosen_type not in ('nature', 'photo', 'art') then
    chosen_type := 'nature';
  end if;
  begin
    insert into public.profiles (id, username, user_types)
    values (new.id, base_username, array[chosen_type]);
  exception when unique_violation then
    insert into public.profiles (id, username, user_types)
    values (new.id, base_username || '-' || substr(new.id::text, 1, 4), array[chosen_type]);
  end;
  return new;
end;
$$;

alter table public.profiles drop constraint if exists profiles_username_length;
alter table public.profiles
  add constraint profiles_username_length
  check (char_length(username) between 3 and 29 and username !~ '[[:cntrl:]]')
  not valid;
