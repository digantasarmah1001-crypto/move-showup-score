-- MOVE! HW3 database: people, plans, who joined, ratings, and analytics events.
-- Row-level security: everyone signed in can see plans and who is going;
-- people can only write their own rows. Ratings stay private: others only see
-- the per-plan result through score_rows(), never who gave which stars.

create extension if not exists pgcrypto;

-- ---------- tables ----------
create table public.profiles (
  id          uuid primary key,              -- = auth.users.id for real people; fixed ids for demo people
  name        text not null check (char_length(name) between 1 and 40),
  area        text not null,
  verified    boolean not null default false, -- ID check (simulated until MOVE! pays for an ID service)
  hue         int not null default 70,
  is_demo     boolean not null default false, -- demo people, clearly labelled in the app
  is_admin    boolean not null default false, -- can open the analytics funnel; set by hand in Supabase
  history     jsonb not null default '[]',    -- demo people's past plans, as score events
  created_at  timestamptz not null default now()
);

create table public.plans (
  id                 uuid primary key default gen_random_uuid(),
  host_id            uuid not null references public.profiles(id) on delete cascade,
  title              text not null check (char_length(title) between 3 and 80),
  category           text not null check (category in ('Sport', 'Drinks', 'Walk', 'Food', 'Culture')),
  place              text not null check (char_length(place) between 3 and 120),
  area               text not null,
  starts_at          timestamptz not null,
  spots              int not null check (spots between 2 and 10),
  image              text,
  host_checked_in_at timestamptz,
  demo_offset_min    int,                     -- demo plans only: restart this many minutes from now
  created_at         timestamptz not null default now()
);
create index plans_starts_at on public.plans (starts_at);

create table public.joins (
  plan_id       uuid not null references public.plans(id) on delete cascade,
  user_id       uuid not null references public.profiles(id) on delete cascade,
  status        text not null default 'joined' check (status in ('joined', 'cancelled', 'checkedIn')),
  joined_at     timestamptz not null default now(),
  cancelled_at  timestamptz,
  checked_in_at timestamptz,
  primary key (plan_id, user_id)
);

create table public.ratings (
  plan_id    uuid not null references public.plans(id) on delete cascade,
  rater_id   uuid not null references public.profiles(id) on delete cascade,
  ratee_id   uuid not null references public.profiles(id) on delete cascade,
  showed_up  boolean not null,
  stars      int check (stars between 1 and 5),
  created_at timestamptz not null default now(),
  primary key (plan_id, rater_id, ratee_id),
  check (rater_id <> ratee_id),
  check (showed_up or stars is null)
);
create index ratings_ratee on public.ratings (ratee_id);

create table public.events (
  id      bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  name    text not null check (char_length(name) <= 40),
  props   jsonb not null default '{}',
  at      timestamptz not null default now()
);
create index events_name_at on public.events (name, at);

-- ---------- a plan can't take more people than it has spots ----------
create function public.check_spots() returns trigger
language plpgsql security definer set search_path = public as $$
declare cap int; taken int;
begin
  if new.status = 'cancelled' then return new; end if;
  select spots into cap from plans where id = new.plan_id;
  select 1 + count(*) into taken from joins
    where plan_id = new.plan_id and status <> 'cancelled' and user_id <> new.user_id;
  if taken >= cap then raise exception 'This plan is full' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger joins_spots before insert or update of status on public.joins
  for each row execute function public.check_spots();

-- ---------- row-level security ----------
alter table public.profiles enable row level security;
alter table public.plans    enable row level security;
alter table public.joins    enable row level security;
alter table public.ratings  enable row level security;
alter table public.events   enable row level security;

create policy "profiles: signed-in people can see profiles" on public.profiles for select to authenticated using (true);
create policy "profiles: create your own" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "profiles: edit your own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "plans: signed-in people can see plans" on public.plans for select to authenticated using (true);
create policy "plans: host your own" on public.plans for insert to authenticated with check (host_id = auth.uid());
create policy "plans: hosts edit their own" on public.plans for update to authenticated using (host_id = auth.uid()) with check (host_id = auth.uid());

create policy "joins: signed-in people can see who is going" on public.joins for select to authenticated using (true);
create policy "joins: join as yourself" on public.joins for insert to authenticated with check (user_id = auth.uid());
create policy "joins: change your own" on public.joins for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "joins: undo your own" on public.joins for delete to authenticated using (user_id = auth.uid());

create policy "ratings: see the ones you gave" on public.ratings for select to authenticated using (rater_id = auth.uid());
create policy "ratings: rate as yourself, only plans you were part of" on public.ratings for insert to authenticated
  with check (rater_id = auth.uid() and (
    exists (select 1 from public.joins j where j.plan_id = ratings.plan_id and j.user_id = auth.uid() and j.status <> 'cancelled')
    or exists (select 1 from public.plans p where p.id = ratings.plan_id and p.host_id = auth.uid())));
create policy "ratings: change the ones you gave" on public.ratings for update to authenticated using (rater_id = auth.uid()) with check (rater_id = auth.uid());

create policy "events: log your own" on public.events for insert to authenticated with check (user_id = auth.uid());
create policy "events: see your own" on public.events for select to authenticated using (user_id = auth.uid());

-- Columns people may write (the rest, like is_admin and is_demo, only the team can set).
revoke insert, update on public.profiles from anon, authenticated;
grant insert (id, name, area, verified, hue) on public.profiles to authenticated;
grant update (id, name, area, verified, hue) on public.profiles to authenticated; -- id: upserts send it; the policy keeps it your own
revoke insert, update on public.plans from anon, authenticated;
grant insert (id, host_id, title, category, place, area, starts_at, spots, image) on public.plans to authenticated;
grant update (host_checked_in_at) on public.plans to authenticated;
revoke all on public.profiles, public.plans, public.joins, public.ratings, public.events from anon;

-- ---------- score inputs without revealing who rated whom ----------
-- One row per person per plan: did the group say they came, and their average stars.
-- Blind until both sides rate: a plan's ratings of you count once you've rated that plan too
-- (or 3 days after it started, so a no-show can't hide from their score by never rating).
create function public.score_rows()
returns table (user_id uuid, plan_id uuid, starts_at timestamptz, showed_up boolean, stars numeric, votes int)
language sql stable security definer set search_path = public as $$
  select r.ratee_id, r.plan_id, p.starts_at,
         count(*) filter (where r.showed_up) * 2 >= count(*),
         avg(r.stars) filter (where r.showed_up),
         count(*)::int
  from ratings r join plans p on p.id = r.plan_id
  where exists (select 1 from ratings mine where mine.plan_id = r.plan_id and mine.rater_id = r.ratee_id)
     or p.starts_at < now() - interval '3 days'
  group by r.ratee_id, r.plan_id, p.starts_at
$$;
revoke execute on function public.score_rows() from public, anon;
grant execute on function public.score_rows() to authenticated;

-- ---------- demo mode (labelled in the app) ----------
-- Demo plans nobody real has joined restart later today once they've begun, so Tonight is never empty.
create function public.refresh_demo_plans() returns int
language sql volatile security definer set search_path = public as $$
  with moved as (
    update plans p set starts_at = now() + make_interval(mins => p.demo_offset_min), host_checked_in_at = null
    where p.demo_offset_min is not null
      and p.starts_at < now() - interval '15 minutes'
      and not exists (select 1 from joins j join profiles u on u.id = j.user_id where j.plan_id = p.id and not u.is_demo)
    returning 1)
  select count(*)::int from moved
$$;

-- A demo person joins a plan you host (shows how a new plan fills up).
create function public.demo_join(p_plan uuid, p_person uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from plans where id = p_plan and host_id = auth.uid()) then
    raise exception 'Only the host can add demo people';
  end if;
  if not exists (select 1 from profiles where id = p_person and is_demo) then
    raise exception 'Not a demo person';
  end if;
  insert into joins (plan_id, user_id) values (p_plan, p_person) on conflict do nothing;
end $$;

-- Demo people you marked as there rate you back, so one tester sees the whole loop.
create function public.demo_rate_back(p_plan uuid) returns int
language sql volatile security definer set search_path = public as $$
  with added as (
    insert into ratings (plan_id, rater_id, ratee_id, showed_up, stars)
    select r.plan_id, r.ratee_id, r.rater_id, true,
           case when abs(hashtext(r.ratee_id::text || r.plan_id::text)) % 3 = 0 then 4 else 5 end
    from ratings r join profiles d on d.id = r.ratee_id and d.is_demo
    where r.plan_id = p_plan and r.rater_id = auth.uid() and r.showed_up
    on conflict do nothing
    returning 1)
  select count(*)::int from added
$$;

revoke execute on function public.refresh_demo_plans(), public.demo_join(uuid, uuid), public.demo_rate_back(uuid) from public, anon;
grant execute on function public.refresh_demo_plans(), public.demo_join(uuid, uuid), public.demo_rate_back(uuid) to authenticated;

-- ---------- analytics funnel (team only) ----------
create function public.admin_funnel(p_days int default 14)
returns table (step text, people bigint, total bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_admin) then
    raise exception 'Only the MOVE! team can see the funnel';
  end if;
  return query
    select s.step, count(distinct e.user_id), count(e.id)
    from unnest(array['signup', 'join_plan', 'check_in', 'ratings_submitted', 'plan_completed']) with ordinality as s(step, n)
    left join events e on e.name = s.step and e.at > now() - make_interval(days => p_days)
    group by s.step, s.n order by s.n;
end $$;

-- Both North Stars: new verified sign-ups, and plans completed (people showed up and rated each other).
create function public.admin_north_stars(p_days int default 14)
returns table (signups bigint, completed_plans bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_admin) then
    raise exception 'Only the MOVE! team can see the North Stars';
  end if;
  return query select
    (select count(*) from profiles where not is_demo and verified and created_at > now() - make_interval(days => p_days)),
    (select count(distinct a.plan_id) from ratings a
       join ratings b on b.plan_id = a.plan_id and b.rater_id = a.ratee_id and b.ratee_id = a.rater_id
       join plans p on p.id = a.plan_id
     where a.showed_up and b.showed_up and p.starts_at > now() - make_interval(days => p_days));
end $$;

revoke execute on function public.admin_funnel(int), public.admin_north_stars(int) from public, anon;
grant execute on function public.admin_funnel(int), public.admin_north_stars(int) to authenticated;
