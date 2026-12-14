-- HW3 additions: where a plan meets (map), and a group chat per plan.

-- ---------- location ----------
alter table public.plans add column lat double precision check (lat between -90 and 90),
                         add column lng double precision check (lng between -180 and 180);
grant insert (lat, lng) on public.plans to authenticated;

-- ---------- chat: one conversation per plan, only for the people in it ----------
create table public.messages (
  id         bigint generated always as identity primary key,
  plan_id    uuid not null references public.plans(id) on delete cascade,
  user_id    uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  body       text not null check (char_length(btrim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index messages_plan on public.messages (plan_id, created_at);

-- In the plan = its host, or joined and not cancelled.
create function public.is_member(p_plan uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from plans where id = p_plan and host_id = auth.uid())
      or exists (select 1 from joins where plan_id = p_plan and user_id = auth.uid() and status <> 'cancelled')
$$;
revoke execute on function public.is_member(uuid) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;

alter table public.messages enable row level security;
create policy "messages: people in the plan can read its chat" on public.messages for select to authenticated using (public.is_member(plan_id));
create policy "messages: people in the plan can post, as themselves" on public.messages for insert to authenticated
  with check (user_id = auth.uid() and public.is_member(plan_id));
revoke all on public.messages from anon;
revoke update, delete on public.messages from authenticated;

-- New messages are pushed to open chats instantly (Supabase Realtime, still filtered by the rules above).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;

-- Demo plans: where they meet (coordinates from OpenStreetMap, see scripts/geocode-places.mjs).
update public.plans set lat = 41.39809, lng = 2.20508 where id = '00000000-0000-4000-8000-0000000000a1';
update public.plans set lat = 41.41939, lng = 2.1617 where id = '00000000-0000-4000-8000-0000000000a2';
update public.plans set lat = 41.40364, lng = 2.20328 where id = '00000000-0000-4000-8000-0000000000a3';
update public.plans set lat = 41.39395, lng = 2.20667 where id = '00000000-0000-4000-8000-0000000000a4';
update public.plans set lat = 41.37935, lng = 2.19002 where id = '00000000-0000-4000-8000-0000000000a5';
update public.plans set lat = 41.40162, lng = 2.15671 where id = '00000000-0000-4000-8000-0000000000a6';
