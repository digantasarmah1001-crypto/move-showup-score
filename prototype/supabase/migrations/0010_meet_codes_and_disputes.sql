-- Step 2: meet codes. While check-in is open, each person in a plan has a 4-digit code. Typing another
-- member's code records that the two of you met, and checks you both in. Only you can read your own code.
-- Step 3: disputes and repeat false reporters. "Didn't come" votes that go against evidence (a check-in or a
-- meeting) are counted per rater; after 3, that rater's "didn't come" votes stop counting. People can contest a
-- "didn't come" that did count; the team sees disputes and flagged raters on the admin page.

create table public.meet_codes (
  plan_id uuid not null references public.plans(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  code    text not null check (code ~ '^[0-9]{4}$'),
  tries   int  not null default 0,               -- wrong codes typed by this person, to stop guessing
  primary key (plan_id, user_id),
  unique (plan_id, code)
);
alter table public.meet_codes enable row level security;
create policy "meet codes: see your own" on public.meet_codes for select to authenticated using (user_id = auth.uid());
revoke all on public.meet_codes from anon;
revoke insert, update, delete on public.meet_codes from authenticated;

create table public.meetings (
  plan_id    uuid not null references public.plans(id) on delete cascade,
  a          uuid not null references public.profiles(id) on delete cascade,
  b          uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (plan_id, a, b),
  check (a < b)
);
alter table public.meetings enable row level security;
create policy "meetings: people in the plan see who met" on public.meetings for select to authenticated using (public.is_member(plan_id));
revoke all on public.meetings from anon;
revoke insert, update, delete on public.meetings from authenticated;

-- Your code for a plan (made the first time you ask). Members only, while check-in is open (demo plans: any time).
create function public.my_meet_code(p_plan uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare p plans%rowtype; c text;
begin
  select * into p from plans where id = p_plan;
  if p.id is null or not public.is_member(p_plan) then raise exception 'Only people in this plan get a meet code' using errcode = 'P0001'; end if;
  if p.demo_offset_min is null and not (now() between p.starts_at - interval '30 minutes' and p.starts_at + interval '3 hours') then
    raise exception 'Meet codes work from 30 minutes before the start until 3 hours after' using errcode = 'P0001';
  end if;
  select code into c from meet_codes where plan_id = p_plan and user_id = auth.uid();
  while c is null loop
    begin
      c := lpad(floor(random() * 10000)::int::text, 4, '0');
      insert into meet_codes (plan_id, user_id, code) values (p_plan, auth.uid(), c);
    exception when unique_violation then
      select code into c from meet_codes where plan_id = p_plan and user_id = auth.uid(); -- null: that code was taken, try another
    end;
  end loop;
  return c;
end $$;

-- Type someone's code. Returns who you met, or null if the code matches nobody in the plan.
create function public.confirm_met(p_plan uuid, p_code text) returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare me uuid := auth.uid(); other uuid;
begin
  perform public.my_meet_code(p_plan); -- members only, while check-in is open
  if (select tries from meet_codes where plan_id = p_plan and user_id = me) >= 10 then
    raise exception 'Too many wrong codes for this plan' using errcode = 'P0001';
  end if;
  select m.user_id into other from meet_codes m
  where m.plan_id = p_plan and m.code = btrim(p_code) and m.user_id <> me
    and (exists (select 1 from plans where id = p_plan and host_id = m.user_id)
         or exists (select 1 from joins where plan_id = p_plan and user_id = m.user_id and status <> 'cancelled'));
  if other is null then
    update meet_codes set tries = tries + 1 where plan_id = p_plan and user_id = me;
    return null;
  end if;
  insert into meetings (plan_id, a, b) values (p_plan, least(me, other), greatest(me, other)) on conflict do nothing;
  -- meeting someone in person is the strongest check-in there is
  update joins set status = 'checkedIn' where plan_id = p_plan and user_id in (me, other) and status = 'joined';
  update plans set host_checked_in_at = now() where id = p_plan and host_id in (me, other) and host_checked_in_at is null;
  return other;
end $$;
revoke execute on function public.my_meet_code(uuid), public.confirm_met(uuid, text) from public, anon;
grant execute on function public.my_meet_code(uuid), public.confirm_met(uuid, text) to authenticated;

-- Votes, with evidence. A "didn't come" is disputed when the person checked in or met the rater, and then
-- doesn't count. A rater with 3 or more disputed "didn't come" votes is flagged: their "didn't come" stops counting.
drop function public.score_rows();
create function public.score_rows()
returns table (user_id uuid, plan_id uuid, starts_at timestamptz, showed_up boolean, stars numeric, votes int, disputed int)
language sql stable security definer set search_path = public as $$
  with ev as (
    select r.*, p.starts_at,
           exists (select 1 from joins j where j.plan_id = r.plan_id and j.user_id = r.ratee_id and j.status = 'checkedIn')
             or (p.host_id = r.ratee_id and p.host_checked_in_at is not null) as checked,
           exists (select 1 from meetings m where m.plan_id = r.plan_id and m.a = least(r.rater_id, r.ratee_id) and m.b = greatest(r.rater_id, r.ratee_id)) as met
    from ratings r join plans p on p.id = r.plan_id
  ),
  flagged as (
    select ev.rater_id from ev where not ev.showed_up and (ev.checked or ev.met) group by ev.rater_id having count(*) >= 3
  ),
  r as (
    select ev.*, (not ev.showed_up and (ev.checked or ev.met)) as is_disputed,
           (not ev.showed_up and ev.rater_id in (select rater_id from flagged)) as from_flagged
    from ev
  )
  select r.ratee_id, r.plan_id, r.starts_at,
         count(*) filter (where r.showed_up) * 2 >= count(*) filter (where not r.is_disputed and not r.from_flagged),
         avg(r.stars) filter (where r.showed_up),
         (count(*) filter (where not r.is_disputed and not r.from_flagged))::int,
         (count(*) filter (where r.is_disputed))::int
  from r
  where exists (select 1 from ratings mine where mine.plan_id = r.plan_id and mine.rater_id = r.ratee_id)
     or r.starts_at < now() - interval '3 days'
  group by r.ratee_id, r.plan_id, r.starts_at
$$;
revoke execute on function public.score_rows() from public, anon;
grant execute on function public.score_rows() to authenticated;

-- Team only: "That's not right" from people who say a counted "didn't come" was wrong.
create function public.admin_disputes(p_days int default 30)
returns table (at timestamptz, plan_title text, plan_id uuid, person text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_admin) then raise exception 'Only the MOVE! team can see disputes'; end if;
  return query
    select e.at, coalesce(p.title, '(plan removed)'), p.id, u.name
    from events e join profiles u on u.id = e.user_id
    left join plans p on p.id::text = e.props->>'planId'
    where e.name = 'dispute' and e.at > now() - make_interval(days => p_days)
    order by e.at desc limit 100;
end $$;

-- Team only: raters whose "didn't come" votes went against evidence. 3 or more: their "didn't come" no longer counts.
create function public.admin_rater_flags()
returns table (rater text, against_evidence int, flagged boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_admin) then raise exception 'Only the MOVE! team can see this'; end if;
  return query
    select u.name, count(*)::int, count(*) >= 3
    from ratings r join plans p on p.id = r.plan_id join profiles u on u.id = r.rater_id
    where not r.showed_up and not u.is_demo
      and (exists (select 1 from joins j where j.plan_id = r.plan_id and j.user_id = r.ratee_id and j.status = 'checkedIn')
           or (p.host_id = r.ratee_id and p.host_checked_in_at is not null)
           or exists (select 1 from meetings m where m.plan_id = r.plan_id and m.a = least(r.rater_id, r.ratee_id) and m.b = greatest(r.rater_id, r.ratee_id)))
    group by u.name order by 2 desc limit 50;
end $$;
revoke execute on function public.admin_disputes(int), public.admin_rater_flags() from public, anon;
grant execute on function public.admin_disputes(int), public.admin_rater_flags() to authenticated;

-- Demo plans: meetings move to the archived copy with everything else; the restarted run gets fresh codes.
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
      update meetings set plan_id = archived where plan_id = p.id;
      -- the demo people who were in it come back to the restarted plan
      insert into joins (plan_id, user_id)
        select p.id, j.user_id from joins j join profiles u on u.id = j.user_id where j.plan_id = archived and u.is_demo and j.user_id <> p.host_id
        on conflict do nothing;
    end if;
    delete from meet_codes where plan_id = p.id; -- a fresh run gets fresh codes
    update plans set starts_at = now() + make_interval(mins => p.demo_offset_min), host_checked_in_at = null where id = p.id;
    moved := moved + 1;
  end loop;
  return moved;
end $$;
revoke execute on function public.refresh_demo_plans() from public, anon;
grant execute on function public.refresh_demo_plans() to authenticated;
