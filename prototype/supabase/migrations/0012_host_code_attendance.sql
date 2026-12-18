-- Attendance by the host's code, a fresh start for real people, and team tools.
--
-- Attendance: from 30 minutes before the start until 3 hours after, the host taps "Start the plan" and gets one
-- 4-digit plan code. Guests check in by typing it, given in person. Who came is decided by check-ins, not by
-- votes: checked in = came; not checked in when check-in closes = no-show. Ratings are stars only, and only
-- between people who checked in. Peer meet codes, disputed votes and flagged raters are no longer needed.
--
-- Team tools: suspend or unsuspend a person, delete an account, cancel any plan, mark someone as there.

-- ---------- out: peer meet codes, meetings, flagged raters ----------
drop function if exists public.confirm_met(uuid, text);
drop function if exists public.my_meet_code(uuid);
drop function if exists public.admin_rater_flags();
drop table if exists public.meetings;
drop table if exists public.meet_codes;

-- demo plans still restart (testing only), now without meetings and meet codes
create or replace function public.refresh_demo_plans() returns int
language plpgsql volatile security definer set search_path = public as $$
declare
  p plans%rowtype;
  archived uuid;
  moved int := 0;
begin
  for p in
    select * from plans
    where demo_offset_min is not null and starts_at < now() - interval '15 minutes'
    for update skip locked
  loop
    if exists (select 1 from joins j join profiles u on u.id = j.user_id where j.plan_id = p.id and not u.is_demo) then
      continue when p.starts_at > now() - interval '3 hours'; -- real people can still check in and rate
      archived := gen_random_uuid();
      insert into plans (id, host_id, title, category, place, area, starts_at, spots, image, host_checked_in_at, created_at, lat, lng, photo_url)
      values (archived, p.host_id, p.title, p.category, p.place, p.area, p.starts_at, p.spots, p.image, p.host_checked_in_at, p.created_at, p.lat, p.lng, p.photo_url);
      update joins set plan_id = archived where plan_id = p.id;
      update ratings set plan_id = archived where plan_id = p.id;
      update messages set plan_id = archived where plan_id = p.id;
      -- the demo people who were in it come back to the restarted plan
      insert into joins (plan_id, user_id)
        select p.id, j.user_id from joins j join profiles u on u.id = j.user_id where j.plan_id = archived and u.is_demo and j.user_id <> p.host_id
        on conflict do nothing;
    end if;
    update plans set starts_at = now() + make_interval(mins => p.demo_offset_min), host_checked_in_at = null where id = p.id;
    moved := moved + 1;
  end loop;
  return moved;
end $$;

-- ---------- who cancelled a plan: the host, or the team (no penalty for the host) ----------
alter table public.plans add column cancelled_by text check (cancelled_by in ('host', 'team'));
update public.plans set cancelled_by = 'host' where cancelled_at is not null;
create or replace function public.cancel_my_plan(p_plan uuid) returns timestamptz
language plpgsql volatile security definer set search_path = public as $$
declare p plans%rowtype;
begin
  select * into p from plans where id = p_plan;
  if p.id is null or p.host_id <> auth.uid() then raise exception 'Only the host can cancel this plan' using errcode = 'P0001'; end if;
  if p.demo_offset_min is not null then raise exception 'Demo plans can''t be cancelled' using errcode = 'P0001'; end if;
  if p.cancelled_at is not null then return p.cancelled_at; end if;
  if p.starts_at <= now() then raise exception 'This plan has already started' using errcode = 'P0001'; end if;
  update plans set cancelled_at = now(), cancelled_by = 'host' where id = p_plan;
  return now();
end $$;

-- ---------- suspended people can't act ----------
alter table public.profiles add column suspended_at timestamptz;
create function public.is_suspended(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = p_user and suspended_at is not null)
$$;
create function public.check_not_suspended() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.is_suspended(auth.uid()) then raise exception 'Your account is suspended' using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger plans_not_suspended before insert on public.plans for each row execute function public.check_not_suspended();
create trigger joins_not_suspended before insert on public.joins for each row execute function public.check_not_suspended();
create trigger messages_not_suspended before insert on public.messages for each row execute function public.check_not_suspended();
create trigger ratings_not_suspended before insert on public.ratings for each row execute function public.check_not_suspended();

-- ---------- the plan code (nobody can read this table: only the functions below) ----------
create table public.plan_codes (
  plan_id uuid primary key references public.plans(id) on delete cascade,
  code    text not null check (code ~ '^[0-9]{4}$')
);
create table public.code_tries (
  plan_id uuid not null references public.plans(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  tries   int not null default 0,
  primary key (plan_id, user_id)
);
alter table public.plan_codes enable row level security;
alter table public.code_tries enable row level security;
revoke all on public.plan_codes, public.code_tries from anon, authenticated;

-- Guests can't mark themselves as checked in: only the code does it (demo plans aside, for testing).
-- Runs as the caller (not security definer): a person updating their own join directly is "authenticated" and is
-- refused; the code functions run as the owner and pass.
create function public.guard_checkin() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user = 'authenticated' and new.status = 'checkedIn'
     and (tg_op = 'INSERT' or old.status is distinct from 'checkedIn')
     and not exists (select 1 from plans where id = new.plan_id and demo_offset_min is not null) then
    raise exception 'Check in with the host''s plan code' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger joins_guard_checkin before insert or update on public.joins for each row execute function public.guard_checkin();
revoke update (host_checked_in_at) on public.plans from authenticated; -- hosts check in by starting the plan

-- The team can fix a check-in after the window closes (see admin_mark_there).
create or replace function public.check_checkin_window() returns trigger
language plpgsql security definer set search_path = public as $$
declare p plans%rowtype; open_ok boolean; team_fix boolean := coalesce(current_setting('move.team_fix', true), '') = '1';
begin
  if tg_table_name = 'joins' then
    if new.status = 'checkedIn' and old.status is distinct from 'checkedIn' then
      select * into p from plans where id = new.plan_id;
      open_ok := now() between p.starts_at - interval '30 minutes' and p.starts_at + interval '3 hours';
      if p.demo_offset_min is null and not open_ok and not team_fix then
        raise exception 'Check-in is open from 30 minutes before the start until 3 hours after' using errcode = 'P0001';
      end if;
      new.checked_in_at := case when p.demo_offset_min is null then now() else coalesce(new.checked_in_at, now()) end;
    end if;
  else
    if new.host_checked_in_at is not null and old.host_checked_in_at is null then
      open_ok := now() between new.starts_at - interval '30 minutes' and new.starts_at + interval '3 hours';
      if new.demo_offset_min is null and not open_ok and not team_fix then
        raise exception 'Check-in is open from 30 minutes before the start until 3 hours after' using errcode = 'P0001';
      end if;
      if new.demo_offset_min is null then new.host_checked_in_at := now(); end if;
    end if;
  end if;
  return new;
end $$;

-- The host starts the plan: gets the code (made the first time) and is checked in.
create function public.start_plan(p_plan uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare p plans%rowtype; c text;
begin
  select * into p from plans where id = p_plan;
  if p.id is null or p.host_id <> auth.uid() then raise exception 'Only the host can start this plan' using errcode = 'P0001'; end if;
  if public.is_suspended(auth.uid()) then raise exception 'Your account is suspended' using errcode = 'P0001'; end if;
  if p.cancelled_at is not null then raise exception 'This plan was cancelled by the host' using errcode = 'P0001'; end if;
  if p.demo_offset_min is null and not (now() between p.starts_at - interval '30 minutes' and p.starts_at + interval '3 hours') then
    raise exception 'You can start the plan from 30 minutes before the start until 3 hours after' using errcode = 'P0001';
  end if;
  select code into c from plan_codes where plan_id = p_plan;
  if c is null then
    c := lpad(floor(random() * 10000)::int::text, 4, '0');
    insert into plan_codes (plan_id, code) values (p_plan, c) on conflict (plan_id) do nothing;
    select code into c from plan_codes where plan_id = p_plan;
  end if;
  update plans set host_checked_in_at = now() where id = p_plan and host_checked_in_at is null;
  return c;
end $$;

-- A guest types the host's code. True: checked in. False: wrong code (10 tries per plan).
create function public.check_in_with_code(p_plan uuid, p_code text) returns boolean
language plpgsql volatile security definer set search_path = public as $$
declare p plans%rowtype; c text; t int;
begin
  select * into p from plans where id = p_plan;
  if p.id is null or not exists (select 1 from joins where plan_id = p_plan and user_id = auth.uid() and status <> 'cancelled') then
    raise exception 'Only people in this plan can check in' using errcode = 'P0001';
  end if;
  if public.is_suspended(auth.uid()) then raise exception 'Your account is suspended' using errcode = 'P0001'; end if;
  if p.cancelled_at is not null then raise exception 'This plan was cancelled by the host' using errcode = 'P0001'; end if;
  if p.demo_offset_min is null and not (now() between p.starts_at - interval '30 minutes' and p.starts_at + interval '3 hours') then
    raise exception 'Check-in is open from 30 minutes before the start until 3 hours after' using errcode = 'P0001';
  end if;
  select tries into t from code_tries where plan_id = p_plan and user_id = auth.uid();
  if coalesce(t, 0) >= 10 then raise exception 'Too many wrong codes for this plan' using errcode = 'P0001'; end if;
  select code into c from plan_codes where plan_id = p_plan;
  if c is null then raise exception 'The host hasn''t started the plan yet' using errcode = 'P0001'; end if;
  if c <> btrim(p_code) then
    insert into code_tries (plan_id, user_id, tries) values (p_plan, auth.uid(), 1)
      on conflict (plan_id, user_id) do update set tries = code_tries.tries + 1;
    return false;
  end if;
  update joins set status = 'checkedIn' where plan_id = p_plan and user_id = auth.uid() and status = 'joined';
  return true;
end $$;
revoke execute on function public.start_plan(uuid), public.check_in_with_code(uuid, text) from public, anon;
grant execute on function public.start_plan(uuid), public.check_in_with_code(uuid, text) to authenticated;

-- ---------- ratings: stars, only between people who checked in ----------
create function public.attended(p_plan uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from plans where id = p_plan and host_id = p_user and host_checked_in_at is not null)
      or exists (select 1 from joins where plan_id = p_plan and user_id = p_user and status = 'checkedIn')
      or exists (select 1 from plans pl join profiles u on u.id = p_user where pl.id = p_plan and pl.demo_offset_min is not null and u.is_demo)
$$;
drop policy "ratings: rate as yourself, only plans you were part of" on public.ratings;
create policy "ratings: stars only between people who checked in" on public.ratings for insert to authenticated
  with check (rater_id = auth.uid() and public.attended(plan_id, auth.uid()) and public.attended(plan_id, ratee_id));

-- ---------- score rows: who came from check-ins, stars from ratings ----------
-- A row per person per plan that had at least one guest. Shown once you've rated, or once check-in has closed.
-- Stars stay hidden until you've rated too, or 3 days have passed.
drop function public.score_rows();
create function public.score_rows()
returns table (user_id uuid, plan_id uuid, starts_at timestamptz, showed_up boolean, stars numeric, votes int, disputed int)
language sql stable security definer set search_path = public as $$
  with att as (
    select p.id as plan_id, p.starts_at, p.host_id as user_id, (p.host_checked_in_at is not null) as checked
    from plans p
    where p.cancelled_at is null and exists (select 1 from joins j where j.plan_id = p.id and j.status <> 'cancelled')
    union all
    select j.plan_id, p.starts_at, j.user_id, (j.status = 'checkedIn')
    from joins j join plans p on p.id = j.plan_id
    where j.status <> 'cancelled' and p.cancelled_at is null
  )
  select a.user_id, a.plan_id, a.starts_at, a.checked,
         case when exists (select 1 from ratings mine where mine.plan_id = a.plan_id and mine.rater_id = a.user_id)
                or a.starts_at < now() - interval '3 days'
              then (select avg(r.stars) from ratings r where r.plan_id = a.plan_id and r.ratee_id = a.user_id and r.stars is not null)
         end,
         1, 0
  from att a
  where (a.checked and exists (select 1 from ratings mine where mine.plan_id = a.plan_id and mine.rater_id = a.user_id))
     or a.starts_at < now() - interval '3 hours'
$$;
revoke execute on function public.score_rows() from public, anon;
grant execute on function public.score_rows() to authenticated;

-- ---------- team tools ----------
create function public.is_team() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and is_admin)
$$;

create function public.admin_people(p_search text default '')
returns table (id uuid, name text, area text, joined timestamptz, hosted int, attended int, no_shows int, reports int, suspended boolean, is_admin boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_team() then raise exception 'Only the MOVE! team can see this' using errcode = 'P0001'; end if;
  return query
    select u.id, u.name, u.area, u.created_at,
      (select count(*) from plans p where p.host_id = u.id)::int,
      ((select count(*) from joins j where j.user_id = u.id and j.status = 'checkedIn')
        + (select count(*) from plans p where p.host_id = u.id and p.host_checked_in_at is not null))::int,
      (select count(*) from joins j join plans p on p.id = j.plan_id
        where j.user_id = u.id and j.status = 'joined' and p.cancelled_at is null and p.starts_at < now() - interval '3 hours')::int,
      (select count(*) from events e join plans p on p.id::text = e.props->>'planId' where e.name = 'report' and p.host_id = u.id)::int,
      u.suspended_at is not null, u.is_admin
    from profiles u
    where not u.is_demo and (coalesce(p_search, '') = '' or u.name ilike '%' || p_search || '%')
    order by u.created_at desc
    limit 200;
end $$;

-- Suspend (or lift it). Their upcoming plans are cancelled by the team, and they leave plans they joined: no penalty.
create function public.admin_suspend(p_user uuid, p_on boolean) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_team() then raise exception 'Only the MOVE! team can do this' using errcode = 'P0001'; end if;
  if p_user = auth.uid() or exists (select 1 from profiles where id = p_user and is_admin) then
    raise exception 'Team accounts can''t be suspended here' using errcode = 'P0001';
  end if;
  update profiles set suspended_at = case when p_on then now() else null end where id = p_user;
  if p_on then
    update plans set cancelled_at = now(), cancelled_by = 'team' where host_id = p_user and cancelled_at is null and starts_at > now();
    update joins j set status = 'cancelled', cancelled_at = null
      from plans p where p.id = j.plan_id and j.user_id = p_user and j.status = 'joined' and p.starts_at > now();
  end if;
end $$;

create function public.admin_delete_person(p_user uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_team() then raise exception 'Only the MOVE! team can do this' using errcode = 'P0001'; end if;
  if p_user = auth.uid() or exists (select 1 from profiles where id = p_user and is_admin) then
    raise exception 'Team accounts can''t be deleted here' using errcode = 'P0001';
  end if;
  delete from profiles where id = p_user;
  delete from auth.users where id = p_user;
end $$;

create function public.admin_cancel_plan(p_plan uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_team() then raise exception 'Only the MOVE! team can do this' using errcode = 'P0001'; end if;
  update plans set cancelled_at = now(), cancelled_by = 'team' where id = p_plan and cancelled_at is null;
  if found then insert into messages (plan_id, user_id, body) values (p_plan, auth.uid(), 'The MOVE! team cancelled this plan.'); end if;
end $$;

-- Someone was there but couldn't enter the code: the team marks them as there, even after check-in closed.
create function public.admin_mark_there(p_plan uuid, p_user uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if not public.is_team() then raise exception 'Only the MOVE! team can do this' using errcode = 'P0001'; end if;
  perform set_config('move.team_fix', '1', true);
  update joins set status = 'checkedIn' where plan_id = p_plan and user_id = p_user and status = 'joined';
  update plans set host_checked_in_at = now() where id = p_plan and host_id = p_user and host_checked_in_at is null;
end $$;

drop function if exists public.admin_disputes(int);
create function public.admin_disputes(p_days int default 30)
returns table (at timestamptz, plan_title text, plan_id uuid, person text, person_id uuid, fixed boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_team() then raise exception 'Only the MOVE! team can see disputes'; end if;
  return query
    select e.at, coalesce(p.title, '(plan removed)'), p.id, u.name, u.id, public.attended(p.id, u.id)
    from events e join profiles u on u.id = e.user_id
    left join plans p on p.id::text = e.props->>'planId'
    where e.name = 'dispute' and e.at > now() - make_interval(days => p_days)
    order by e.at desc limit 100;
end $$;

revoke execute on function public.admin_people(text), public.admin_suspend(uuid, boolean), public.admin_delete_person(uuid),
  public.admin_cancel_plan(uuid), public.admin_mark_there(uuid, uuid), public.admin_disputes(int) from public, anon;
grant execute on function public.admin_people(text), public.admin_suspend(uuid, boolean), public.admin_delete_person(uuid),
  public.admin_cancel_plan(uuid), public.admin_mark_there(uuid, uuid), public.admin_disputes(int) to authenticated;
