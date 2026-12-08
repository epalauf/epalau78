-- Social layer: likes, visit counts and a per-space guestbook.
--
-- Run manually in the Supabase dashboard SQL editor (project not linked to CLI).
-- Idempotent: safe to re-run.

-- ─── counters on creations ───────────────────────────────────────────────────
alter table public.creations
  add column if not exists like_count integer not null default 0,
  add column if not exists visit_count integer not null default 0;

create index if not exists creations_public_likes_idx
  on public.creations (is_public, like_count desc);
create index if not exists creations_public_visits_idx
  on public.creations (is_public, visit_count desc);

-- Owners may update their own creations, but never the counters: those only
-- change through the security-definer functions below (which run as the
-- table owner, not as the client's `authenticated`/`anon` role).
create or replace function public.protect_creation_counters()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.like_count := 0;
      new.visit_count := 0;
    else
      new.like_count := old.like_count;
      new.visit_count := old.visit_count;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists creations_protect_counters on public.creations;
create trigger creations_protect_counters
  before insert or update on public.creations
  for each row execute function public.protect_creation_counters();

-- Only real edits bump updated_at, so likes/visits don't reshuffle "recent".
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  if (new.title, new.scene_data, new.thumbnail_url, new.is_public)
     is distinct from
     (old.title, old.scene_data, old.thumbnail_url, old.is_public) then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

-- ─── likes ───────────────────────────────────────────────────────────────────
create table if not exists public.creation_likes (
  creation_id uuid not null references public.creations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (creation_id, user_id)
);

create index if not exists creation_likes_user_idx on public.creation_likes (user_id);

alter table public.creation_likes enable row level security;

-- Users see their own likes (to show the filled heart); counts are public
-- through creations.like_count, so who-liked-what stays private.
drop policy if exists "Users can see own likes" on public.creation_likes;
create policy "Users can see own likes"
  on public.creation_likes for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can like visible creations" on public.creation_likes;
create policy "Users can like visible creations"
  on public.creation_likes for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.creations c
      where c.id = creation_id
        and (c.is_public or c.user_id = (select auth.uid()))
    )
  );

drop policy if exists "Users can unlike" on public.creation_likes;
create policy "Users can unlike"
  on public.creation_likes for delete to authenticated
  using ((select auth.uid()) = user_id);

create or replace function public.sync_like_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update public.creations set like_count = like_count + 1
      where id = new.creation_id;
  elsif tg_op = 'DELETE' then
    update public.creations set like_count = greatest(like_count - 1, 0)
      where id = old.creation_id;
  end if;
  return null;
end;
$$;

drop trigger if exists creation_likes_sync_count on public.creation_likes;
create trigger creation_likes_sync_count
  after insert or delete on public.creation_likes
  for each row execute function public.sync_like_count();

-- ─── visits ──────────────────────────────────────────────────────────────────
-- Counts a view of a public space. The client calls it at most once per
-- browser session per space; owners viewing their own space don't count.
create or replace function public.record_visit(p_creation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.creations
    set visit_count = visit_count + 1
    where id = p_creation_id
      and is_public
      and user_id is distinct from (select auth.uid());
end;
$$;

revoke all on function public.record_visit(uuid) from public;
grant execute on function public.record_visit(uuid) to anon, authenticated;

-- ─── guestbook ───────────────────────────────────────────────────────────────
create table if not exists public.guestbook_entries (
  id uuid primary key default gen_random_uuid(),
  creation_id uuid not null references public.creations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  message text not null
    check (char_length(btrim(message)) between 1 and 280),
  created_at timestamptz not null default now()
);

create index if not exists guestbook_creation_idx
  on public.guestbook_entries (creation_id, created_at desc);

alter table public.guestbook_entries enable row level security;

drop policy if exists "Guestbook readable where the space is" on public.guestbook_entries;
create policy "Guestbook readable where the space is"
  on public.guestbook_entries for select
  using (
    exists (
      select 1 from public.creations c
      where c.id = creation_id
        and (c.is_public or c.user_id = (select auth.uid()))
    )
  );

drop policy if exists "Users can sign visible guestbooks" on public.guestbook_entries;
create policy "Users can sign visible guestbooks"
  on public.guestbook_entries for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.creations c
      where c.id = creation_id
        and (c.is_public or c.user_id = (select auth.uid()))
    )
  );

-- Authors can remove their note; space owners can moderate their guestbook.
drop policy if exists "Authors and space owners can delete notes" on public.guestbook_entries;
create policy "Authors and space owners can delete notes"
  on public.guestbook_entries for delete to authenticated
  using (
    (select auth.uid()) = user_id
    or exists (
      select 1 from public.creations c
      where c.id = creation_id and c.user_id = (select auth.uid())
    )
  );
