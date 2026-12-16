-- Demo plans used to stay in the past forever once a real person had joined one.
-- Now, when check-in has closed (3 h after the start), everything real people did in it (joins, ratings, chat)
-- moves to an archived copy of the plan, so their history and scores stay exactly as they were.
-- The demo plan then restarts later today with only its demo people, under the same id.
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
revoke execute on function public.refresh_demo_plans() from public, anon;
grant execute on function public.refresh_demo_plans() to authenticated;
