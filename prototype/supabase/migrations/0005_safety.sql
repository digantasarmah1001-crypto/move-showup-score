-- Store readiness: blocking people, deleting your own account, an 18+ rule, and a keep-alive.

-- ---------- blocking ----------
create table public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
alter table public.blocks enable row level security;
-- You see, add and remove only your own blocks. Nobody learns who blocked them.
create policy "blocks: see your own" on public.blocks for select to authenticated using (blocker_id = auth.uid());
create policy "blocks: block as yourself" on public.blocks for insert to authenticated with check (blocker_id = auth.uid());
create policy "blocks: unblock your own" on public.blocks for delete to authenticated using (blocker_id = auth.uid());
revoke all on public.blocks from anon;

-- True when either person has blocked the other (readable without revealing who blocked whom).
create function public.blocked_between(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from blocks where (blocker_id = a and blocked_id = b) or (blocker_id = b and blocked_id = a))
$$;
revoke execute on function public.blocked_between(uuid, uuid) from public, anon;
grant execute on function public.blocked_between(uuid, uuid) to authenticated;

-- Plans hosted by someone you blocked, or who blocked you, disappear for both of you.
drop policy "plans: signed-in people can see plans" on public.plans;
create policy "plans: signed-in people see plans, except across a block" on public.plans for select to authenticated
  using (not public.blocked_between(auth.uid(), host_id));

-- Their chat messages are hidden from you too.
drop policy "messages: people in the plan can read its chat" on public.messages;
create policy "messages: plan members read its chat, minus blocked people" on public.messages for select to authenticated
  using (public.is_member(plan_id) and not public.blocked_between(auth.uid(), user_id));

-- Nobody can join a plan across a block (either way).
create function public.check_block_on_join() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from plans p where p.id = new.plan_id and public.blocked_between(new.user_id, p.host_id)) then
    raise exception 'You can''t join this plan' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger joins_blocked before insert on public.joins for each row execute function public.check_block_on_join();

-- ---------- delete my account ----------
-- Removes the person's profile (and with it their plans, joins, ratings, messages, events and blocks)
-- and their sign-in. Only ever the caller's own account.
create function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from profiles where id = me and is_demo) then raise exception 'Demo people can''t be deleted this way'; end if;
  delete from public.profiles where id = me;
  delete from auth.users where id = me;
end $$;
revoke execute on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------- 18 and over ----------
-- New profiles must confirm the person is 18 or over (the app checks the date of birth and stores only yes/no).
alter table public.profiles add column adult boolean not null default false;
update public.profiles set adult = true where is_demo;
grant insert (adult) on public.profiles to authenticated;
grant update (adult) on public.profiles to authenticated;
drop policy "profiles: create your own" on public.profiles;
create policy "profiles: create your own, 18 and over" on public.profiles for insert to authenticated with check (id = auth.uid() and adult);

-- ---------- keep-alive ----------
-- A free Supabase project pauses after a week without use; a scheduled job calls this every few days.
create function public.keepalive() returns timestamptz
language sql stable security definer set search_path = public as $$ select now() $$;
grant execute on function public.keepalive() to anon, authenticated;
