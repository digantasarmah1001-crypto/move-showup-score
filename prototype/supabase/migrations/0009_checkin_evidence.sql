-- Check-in becomes evidence.
-- 1. The database decides when a check-in counts: from 30 minutes before the start until 3 hours after,
--    by its own clock (the phone's clock can be moved). Demo plans stay open, so testers can jump ahead.
-- 2. A "Didn't come" about someone who checked in is disputed: it doesn't count for or against them.

create or replace function public.check_checkin_window() returns trigger
language plpgsql security definer set search_path = public as $$
declare p plans%rowtype; open_ok boolean;
begin
  if tg_table_name = 'joins' then
    if new.status = 'checkedIn' and old.status is distinct from 'checkedIn' then
      select * into p from plans where id = new.plan_id;
      open_ok := now() between p.starts_at - interval '30 minutes' and p.starts_at + interval '3 hours';
      if p.demo_offset_min is null and not open_ok then
        raise exception 'Check-in is open from 30 minutes before the start until 3 hours after' using errcode = 'P0001';
      end if;
      new.checked_in_at := case when p.demo_offset_min is null then now() else coalesce(new.checked_in_at, now()) end;
    end if;
  else
    if new.host_checked_in_at is not null and old.host_checked_in_at is null then
      open_ok := now() between new.starts_at - interval '30 minutes' and new.starts_at + interval '3 hours';
      if new.demo_offset_min is null and not open_ok then
        raise exception 'Check-in is open from 30 minutes before the start until 3 hours after' using errcode = 'P0001';
      end if;
      if new.demo_offset_min is null then new.host_checked_in_at := now(); end if;
    end if;
  end if;
  return new;
end $$;

create trigger joins_checkin_window before update on public.joins for each row execute function public.check_checkin_window();
create trigger plans_checkin_window before update on public.plans for each row execute function public.check_checkin_window();

-- Score rows per person and plan. Disputed votes (a "Didn't come" about someone who checked in) are left out;
-- if they were the only votes, votes is 0 and the app leaves that plan out of the score.
drop function public.score_rows();
create function public.score_rows()
returns table (user_id uuid, plan_id uuid, starts_at timestamptz, showed_up boolean, stars numeric, votes int, disputed int)
language sql stable security definer set search_path = public as $$
  with r as (
    select r.*, p.starts_at,
           (not r.showed_up and (
              exists (select 1 from joins j where j.plan_id = r.plan_id and j.user_id = r.ratee_id and j.status = 'checkedIn')
              or (p.host_id = r.ratee_id and p.host_checked_in_at is not null))) as is_disputed
    from ratings r join plans p on p.id = r.plan_id
  )
  select r.ratee_id, r.plan_id, r.starts_at,
         count(*) filter (where r.showed_up) * 2 >= count(*) filter (where not r.is_disputed),
         avg(r.stars) filter (where r.showed_up),
         (count(*) filter (where not r.is_disputed))::int,
         (count(*) filter (where r.is_disputed))::int
  from r
  where exists (select 1 from ratings mine where mine.plan_id = r.plan_id and mine.rater_id = r.ratee_id)
     or r.starts_at < now() - interval '3 days'
  group by r.ratee_id, r.plan_id, r.starts_at
$$;
revoke execute on function public.score_rows() from public, anon;
grant execute on function public.score_rows() to authenticated;
