-- Hosts can cancel a plan they posted. It is cancelled, not deleted: the plan, its chat and everyone's
-- history stay. Nobody can join or check in to a cancelled plan. A host who cancels less than 2 hours before
-- the start gets a late cancel on their record, the same as a guest who leaves late (counted in the app's score).
alter table public.plans add column cancelled_at timestamptz;

create function public.cancel_my_plan(p_plan uuid) returns timestamptz
language plpgsql volatile security definer set search_path = public as $$
declare p plans%rowtype;
begin
  select * into p from plans where id = p_plan;
  if p.id is null or p.host_id <> auth.uid() then raise exception 'Only the host can cancel this plan' using errcode = 'P0001'; end if;
  if p.demo_offset_min is not null then raise exception 'Demo plans can''t be cancelled' using errcode = 'P0001'; end if;
  if p.cancelled_at is not null then return p.cancelled_at; end if;
  if p.starts_at <= now() then raise exception 'This plan has already started' using errcode = 'P0001'; end if;
  update plans set cancelled_at = now() where id = p_plan;
  return now();
end $$;
revoke execute on function public.cancel_my_plan(uuid) from public, anon;
grant execute on function public.cancel_my_plan(uuid) to authenticated;

-- A cancelled plan takes no new joins and no check-ins.
create function public.check_plan_not_cancelled() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'INSERT' or (new.status = 'checkedIn' and old.status is distinct from 'checkedIn'))
     and exists (select 1 from plans where id = new.plan_id and cancelled_at is not null) then
    raise exception 'This plan was cancelled by the host' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger joins_plan_cancelled before insert or update on public.joins for each row execute function public.check_plan_not_cancelled();

-- The host can't check in to their own cancelled plan either.
create function public.check_host_checkin_not_cancelled() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.host_checked_in_at is not null and old.host_checked_in_at is null and new.cancelled_at is not null then
    raise exception 'This plan was cancelled by the host' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger plans_cancelled_checkin before update on public.plans for each row execute function public.check_host_checkin_not_cancelled();
