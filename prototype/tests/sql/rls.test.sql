\set ON_ERROR_STOP 1
\set A '11111111-1111-4111-8111-111111111111'
\set B '22222222-2222-4222-8222-222222222222'
\set MARTA '00000000-0000-4000-8000-000000000001'
\set PADEL '00000000-0000-4000-8000-0000000000a3'
\set PING '00000000-0000-4000-8000-0000000000a1'
create or replace function pg_temp.expect_fail(sql text, label text) returns void language plpgsql as $$
begin execute sql; raise exception 'SHOULD HAVE FAILED: %', label;
exception when others then if sqlerrm like 'SHOULD HAVE FAILED%' then raise; end if; raise notice 'ok (blocked): % -> %', label, sqlerrm; end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
insert into profiles (id, name, area, verified, adult) values (:'A', 'Alex', 'Poblenou', true, true);
select pg_temp.expect_fail($$insert into profiles (id, name, area, adult) values ('33333333-3333-4333-8333-333333333333', 'Fake', 'Sants', true)$$, 'create someone else''s profile');
select pg_temp.expect_fail($$update profiles set is_admin = true where id = auth.uid()$$, 'make yourself admin');
select pg_temp.expect_fail($$insert into joins (plan_id, user_id) values ('00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-000000000002')$$, 'join as someone else');
select pg_temp.expect_fail($$select admin_funnel()$$, 'non-admin opens the funnel');
insert into joins (plan_id, user_id) values (:'PADEL', :'A');
insert into events (name) values ('signup'), ('join_plan');
-- B signs up and also joins padel: it is now full (host Marta + Ana + A + B = 4)
select set_config('request.jwt.claim.sub', :'B', false);
insert into profiles (id, name, area, verified, adult) values (:'B', 'Bea', 'Gràcia', true, true);
insert into joins (plan_id, user_id) values (:'PADEL', :'B');
select pg_temp.expect_fail($$update joins set status = 'joined' where false; insert into joins (plan_id, user_id) select '00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-000000000004'$$, 'overfill a plan');
do $$ begin if (select count(*) from events) <> 0 then raise exception 'B can see A''s events'; end if; raise notice 'ok: B cannot see A''s events'; end $$;
-- A checks in, rates Marta (came, 5) and B (came, 4); demo people rate back
select set_config('request.jwt.claim.sub', :'A', false);
update joins set status = 'checkedIn', checked_in_at = now() where plan_id = :'PADEL' and user_id = auth.uid();
reset role; update joins set status = 'checkedIn' where plan_id = :'PADEL' and user_id = :'B'; set role authenticated;  -- B was there too
insert into ratings (plan_id, rater_id, ratee_id, showed_up, stars) values (:'PADEL', :'A', :'MARTA', true, 5), (:'PADEL', :'A', :'B', true, 4);
select pg_temp.expect_fail($$insert into ratings (plan_id, rater_id, ratee_id, showed_up, stars) values ('00000000-0000-4000-8000-0000000000a1', auth.uid(), '00000000-0000-4000-8000-000000000001', true, 5)$$, 'rate a plan you were not part of');
select demo_rate_back(:'PADEL') as demo_ratings_back;
do $$ begin
  if (select count(*) from score_rows() where user_id = auth.uid()) <> 1 then raise exception 'A should see their rating from Marta'; end if;
  raise notice 'ok: A sees their own score row after rating';
  if exists (select 1 from score_rows() where user_id = '22222222-2222-4222-8222-222222222222') then raise exception 'B rated nothing yet, so their row must stay hidden'; end if;
  raise notice 'ok: B''s ratings stay hidden until B rates too';
  if (select count(*) from ratings) <> 2 then raise exception 'A should only read the ratings A gave'; end if;
  raise notice 'ok: A reads only the ratings A gave';
end $$;
-- demo plans: push padel into the past; real people can still check in, so it stays; ping-pong moves
reset role;
update plans set starts_at = now() - interval '2 hours';
update profiles set is_admin = true where id = :'A';
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
select refresh_demo_plans() as demo_plans_moved;
do $$ begin
  if (select starts_at from plans where id = '00000000-0000-4000-8000-0000000000a3') > now() then raise exception 'padel has real people and must keep its time'; end if;
  if (select starts_at from plans where id = '00000000-0000-4000-8000-0000000000a1') < now() then raise exception 'ping-pong should restart later'; end if;
  raise notice 'ok: demo plans restart, plans with real people keep their time while check-in is open';
end $$;
select * from admin_funnel();
select * from admin_north_stars();

-- ---------- chat: members only ----------
reset role;
update plans set starts_at = now() + interval '1 hour' where id = :'PING';
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
insert into joins (plan_id, user_id) values (:'PING', :'A');
insert into messages (plan_id, body) values (:'PING', 'See you at the tables!');
select pg_temp.expect_fail($$insert into messages (plan_id, user_id, body) values ('00000000-0000-4000-8000-0000000000a1', '22222222-2222-4222-8222-222222222222', 'pretending to be B')$$, 'post as someone else');
select pg_temp.expect_fail($$insert into messages (plan_id, body) values ('00000000-0000-4000-8000-0000000000a1', '   ')$$, 'post an empty message');
select set_config('request.jwt.claim.sub', :'B', false);
do $$ begin if (select count(*) from messages) <> 0 then raise exception 'B is not in ping-pong but can read its chat'; end if; raise notice 'ok: people outside a plan cannot read its chat'; end $$;
select pg_temp.expect_fail($$insert into messages (plan_id, body) values ('00000000-0000-4000-8000-0000000000a1', 'hi')$$, 'post in a plan you are not in');
insert into joins (plan_id, user_id) values (:'PING', :'B');
do $$ begin if (select count(*) from messages) <> 1 then raise exception 'B joined ping-pong and should now read its chat'; end if; raise notice 'ok: after joining, the chat opens'; end $$;
update joins set status = 'cancelled', cancelled_at = now() where plan_id = :'PING' and user_id = auth.uid();
do $$ begin if (select count(*) from messages) <> 0 then raise exception 'B left ping-pong and should lose the chat'; end if; raise notice 'ok: leaving a plan closes its chat'; end $$;

-- ---------- reports: only the team sees them ----------
select set_config('request.jwt.claim.sub', :'B', false);
insert into events (name, props) values ('report', jsonb_build_object('planId', :'PADEL'));
select pg_temp.expect_fail($$select admin_reports()$$, 'non-admin reads reports');
select set_config('request.jwt.claim.sub', :'A', false);
do $$ begin if (select count(*) from admin_reports() where reported_by = 'Bea') <> 1 then raise exception 'the team should see Bea''s report'; end if; raise notice 'ok: the team sees reports, with the plan and who reported it'; end $$;

-- ---------- blocking ----------
\set C '33333333-3333-4333-8333-333333333333'
select set_config('request.jwt.claim.sub', :'A', false);
insert into plans (id, host_id, title, category, place, area, starts_at, spots) values ('44444444-4444-4444-8444-444444444444', :'A', 'Alex hosts', 'Walk', 'Somewhere public', 'Poblenou', now() + interval '2 hours', 4);
insert into messages (plan_id, body) values (:'PADEL', 'from Alex in padel');
insert into blocks (blocker_id, blocked_id) values (:'A', :'B');
select pg_temp.expect_fail($$insert into blocks (blocker_id, blocked_id) values ('22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111')$$, 'block on someone else''s behalf');
select set_config('request.jwt.claim.sub', :'B', false);
do $$ begin
  if exists (select 1 from plans where host_id = '11111111-1111-4111-8111-111111111111') then raise exception 'B should not see plans from someone who blocked them'; end if;
  raise notice 'ok: a block hides plans in both directions';
  if exists (select 1 from messages where user_id = '11111111-1111-4111-8111-111111111111') then raise exception 'B should not see chat messages across a block'; end if;
  raise notice 'ok: a block hides chat messages';
  if exists (select 1 from blocks) then raise exception 'B must not learn who blocked them'; end if;
  raise notice 'ok: nobody can see who blocked them';
end $$;
select pg_temp.expect_fail($$insert into joins (plan_id, user_id) values ('44444444-4444-4444-8444-444444444444', '22222222-2222-4222-8222-222222222222')$$, 'join a plan across a block');
select set_config('request.jwt.claim.sub', :'A', false);
delete from blocks where blocked_id = :'B';
select set_config('request.jwt.claim.sub', :'B', false);
do $$ begin if not exists (select 1 from plans where host_id = '11111111-1111-4111-8111-111111111111') then raise exception 'unblocking should bring the plan back'; end if; raise notice 'ok: unblocking undoes it'; end $$;

-- ---------- 18 and over ----------
reset role;
insert into auth.users (id, email) values (:'C', 'c@example.com');
set role authenticated;
select set_config('request.jwt.claim.sub', :'C', false);
select pg_temp.expect_fail($$insert into profiles (id, name, area) values ('33333333-3333-4333-8333-333333333333', 'Cleo', 'Sants')$$, 'create a profile without confirming 18+');
insert into profiles (id, name, area, adult) values (:'C', 'Cleo', 'Sants', true);
insert into joins (plan_id, user_id) values ('44444444-4444-4444-8444-444444444444', :'C');
insert into events (name) values ('signup');

-- ---------- delete my account ----------
select delete_my_account();
reset role;
do $$ begin
  if exists (select 1 from profiles where id = '33333333-3333-4333-8333-333333333333') or exists (select 1 from auth.users where id = '33333333-3333-4333-8333-333333333333')
     or exists (select 1 from joins where user_id = '33333333-3333-4333-8333-333333333333') or exists (select 1 from events where user_id = '33333333-3333-4333-8333-333333333333')
  then raise exception 'deleting an account should remove the person and everything they made'; end if;
  raise notice 'ok: delete my account removes the sign-in, profile, joins and events';
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub', :'MARTA', false);
select pg_temp.expect_fail($$select delete_my_account()$$, 'delete a demo person');
set role anon;
select keepalive() is not null as keepalive_ok;
reset role;

-- ---------- photos ----------
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
update profiles set photo_url = 'https://example.supabase.co/storage/v1/object/public/photos/' || :'A' || '/me.jpg' where id = :'A';
select pg_temp.expect_fail($$update profiles set photo_url = 'https://evil.example.com/tracker.gif' where id = current_setting('request.jwt.claim.sub')::uuid$$, 'set a profile photo from an outside address');
update profiles set photo_url = 'https://example.supabase.co/storage/v1/object/public/photos/x/y.jpg' where id = :'B';
reset role;
do $$ begin
  if (select photo_url from profiles where id = '11111111-1111-4111-8111-111111111111') is null then raise exception 'a person should be able to set their own photo'; end if;
  if (select photo_url from profiles where id = '22222222-2222-4222-8222-222222222222') is not null then raise exception 'nobody should change another person''s photo'; end if;
  raise notice 'ok: people set only their own photo, and only from MOVE!''s photo storage';
end $$;

-- ---------- demo plans restart, and real people keep their history ----------
reset role;
update plans set starts_at = now() - interval '4 hours' where id = '00000000-0000-4000-8000-0000000000a3';
insert into joins (plan_id, user_id, status) values ('00000000-0000-4000-8000-0000000000a3', :'A', 'checkedIn') on conflict (plan_id, user_id) do update set status = 'checkedIn';
insert into ratings (plan_id, rater_id, ratee_id, showed_up, stars) values ('00000000-0000-4000-8000-0000000000a3', :'A', :'MARTA', true, 5) on conflict do nothing;
insert into messages (plan_id, user_id, body) values ('00000000-0000-4000-8000-0000000000a3', :'A', 'see you at court 3');
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
select refresh_demo_plans() >= 1 as restarted;
reset role;
do $$ declare archived uuid; begin
  if (select starts_at from plans where id = '00000000-0000-4000-8000-0000000000a3') < now() then raise exception 'the demo plan should restart in the future'; end if;
  if exists (select 1 from joins where plan_id = '00000000-0000-4000-8000-0000000000a3' and user_id = '11111111-1111-4111-8111-111111111111') then raise exception 'the restarted plan should not include the real person'; end if;
  if not exists (select 1 from joins where plan_id = '00000000-0000-4000-8000-0000000000a3' and user_id = '00000000-0000-4000-8000-000000000005') then raise exception 'the demo person should be back in the restarted plan'; end if;
  select plan_id into archived from joins where user_id = '11111111-1111-4111-8111-111111111111' and status = 'checkedIn' and plan_id <> '00000000-0000-4000-8000-0000000000a3' limit 1;
  if archived is null or (select starts_at from plans where id = archived) > now() - interval '3 hours'
     or not exists (select 1 from ratings where plan_id = archived) or not exists (select 1 from messages where plan_id = archived)
  then raise exception 'the real person''s join, rating and chat should move to an archived copy'; end if;
  raise notice 'ok: a finished demo plan restarts, and real people keep their join, rating and chat on an archived copy';
end $$;

-- ---------- attendance by the host's plan code ----------
\set REAL '55555555-5555-4555-8555-555555555555'
\set LATER '55555555-5555-4555-8555-555555555556'
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
insert into plans (id, host_id, title, category, place, area, starts_at, spots) values
  (:'REAL', :'A', 'Real evening walk', 'Walk', 'Bunkers del Carmel', 'Gràcia', now() + interval '10 minutes', 4),
  (:'LATER', :'A', 'Later walk', 'Walk', 'Bunkers del Carmel', 'Gràcia', now() + interval '5 hours', 4);
select pg_temp.expect_fail($$select start_plan('55555555-5555-4555-8555-555555555556')$$, 'start a plan hours before it begins');
select set_config('request.jwt.claim.sub', :'B', false);
insert into joins (plan_id, user_id) values (:'REAL', :'B');
select pg_temp.expect_fail($$update joins set status = 'checkedIn' where plan_id = '55555555-5555-4555-8555-555555555555' and user_id = auth.uid()$$, 'check yourself in without the code');
select pg_temp.expect_fail($$select check_in_with_code('55555555-5555-4555-8555-555555555555', '0000')$$, 'check in before the host has started the plan');
select pg_temp.expect_fail($$select start_plan('55555555-5555-4555-8555-555555555555')$$, 'a guest starts the host''s plan');
select pg_temp.expect_fail($$select * from plan_codes$$, 'read the plan codes table');
select set_config('request.jwt.claim.sub', :'A', false);
select start_plan(:'REAL') as host_code \gset
select set_config('request.jwt.claim.sub', :'B', false);
select check_in_with_code(:'REAL', lpad(((:'host_code'::int + 1) % 10000)::text, 4, '0')) as wrong_code_checks_in \gset
select check_in_with_code(:'REAL', :'host_code') as right_code_checks_in \gset
reset role;
do $$ begin
  if (select host_checked_in_at from plans where id = '55555555-5555-4555-8555-555555555555') is null then raise exception 'starting the plan should check the host in'; end if;
  if (select status from joins where plan_id = '55555555-5555-4555-8555-555555555555' and user_id = '22222222-2222-4222-8222-222222222222') <> 'checkedIn' then raise exception 'the right code should check the guest in'; end if;
  raise notice 'ok: the host starts the plan and gets the code; guests check in only with it';
end $$;
create temp table codes_check as select :'wrong_code_checks_in'::boolean as wrong_ok, :'right_code_checks_in'::boolean as right_ok;
do $$ begin
  if (select wrong_ok from codes_check) or not (select right_ok from codes_check) then raise exception 'a wrong code must not check you in'; end if;
  raise notice 'ok: a wrong code doesn''t count';
end $$;
-- ratings: stars only between people who checked in
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
insert into ratings (plan_id, rater_id, ratee_id, showed_up, stars) values (:'REAL', :'A', :'B', true, 4);
select set_config('request.jwt.claim.sub', :'B', false);
insert into ratings (plan_id, rater_id, ratee_id, showed_up, stars) values (:'REAL', :'B', :'A', true, 5);
do $$ declare s boolean; st numeric; begin
  select showed_up, stars into s, st from score_rows() where user_id = '22222222-2222-4222-8222-222222222222' and plan_id = '55555555-5555-4555-8555-555555555555';
  if not s or st <> 4 then raise exception 'a checked-in guest should count as there, with their stars'; end if;
  raise notice 'ok: who came comes from check-ins, stars from ratings';
end $$;
-- a no-show: someone who joined and never checked in, once check-in has closed
reset role;
insert into joins (plan_id, user_id) values (:'LATER', :'B');
update plans set starts_at = now() - interval '4 hours' where id = :'LATER';
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
select pg_temp.expect_fail($$insert into ratings (plan_id, rater_id, ratee_id, showed_up, stars) values ('55555555-5555-4555-8555-555555555556', auth.uid(), '22222222-2222-4222-8222-222222222222', true, 5)$$, 'rate someone who never checked in');
do $$ declare s boolean; begin
  select showed_up into s from score_rows() where user_id = '22222222-2222-4222-8222-222222222222' and plan_id = '55555555-5555-4555-8555-555555555556';
  if s is distinct from false then raise exception 'a guest who never checked in should be a no-show once check-in closes'; end if;
  raise notice 'ok: no check-in by the time check-in closes is a no-show';
end $$;
reset role;

-- ---------- the team: suspend, mark there, cancel, delete ----------
set role authenticated;
select set_config('request.jwt.claim.sub', :'B', false);
select pg_temp.expect_fail($$select * from admin_people()$$, 'list people without being on the team');
select pg_temp.expect_fail($$select admin_suspend('11111111-1111-4111-8111-111111111111', true)$$, 'suspend someone without being on the team');
select set_config('request.jwt.claim.sub', :'A', false);
select admin_mark_there(:'LATER', :'B');
do $$ begin
  if (select status from joins where plan_id = '55555555-5555-4555-8555-555555555556' and user_id = '22222222-2222-4222-8222-222222222222') <> 'checkedIn' then raise exception 'the team should be able to mark someone as there'; end if;
  if (select count(*) from admin_people('') where name = 'Bea B') > 1 then raise exception 'odd'; end if;
  raise notice 'ok: the team can mark someone as there after check-in closed';
end $$;
select admin_suspend(:'B', true);
select set_config('request.jwt.claim.sub', :'B', false);
select pg_temp.expect_fail($$insert into plans (id, host_id, title, category, place, area, starts_at, spots) values (gen_random_uuid(), auth.uid(), 'Sneaky plan', 'Walk', 'Somewhere', 'Gràcia', now() + interval '2 hours', 4)$$, 'post a plan while suspended');
select pg_temp.expect_fail($$insert into messages (plan_id, body) values ('55555555-5555-4555-8555-555555555555', 'hello')$$, 'chat while suspended');
select set_config('request.jwt.claim.sub', :'A', false);
do $$ begin
  if not exists (select 1 from admin_people('') where suspended) then raise exception 'the team should see who is suspended'; end if;
  raise notice 'ok: a suspended person can''t post or chat, and the team sees it';
end $$;
select admin_suspend(:'B', false);
select pg_temp.expect_fail($$select admin_suspend('11111111-1111-4111-8111-111111111111', true)$$, 'the team suspends its own account');
reset role;

-- ---------- hosts can cancel their own plan ----------
\set R6 '77777777-7777-4777-8777-777777777776'
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
insert into plans (id, host_id, title, category, place, area, starts_at, spots) values (:'R6', :'A', 'Evening padel', 'Sport', 'Club Poblenou', 'Poblenou', now() + interval '20 minutes', 4);
select set_config('request.jwt.claim.sub', :'B', false);
insert into joins (plan_id, user_id) values (:'R6', :'B');
select pg_temp.expect_fail($$select cancel_my_plan('77777777-7777-4777-8777-777777777776')$$, 'cancel someone else''s plan');
select set_config('request.jwt.claim.sub', :'A', false);
select pg_temp.expect_fail($$select cancel_my_plan('55555555-5555-4555-8555-555555555556')$$, 'cancel a plan that has already started');
select cancel_my_plan(:'R6') is not null as host_cancelled;
select set_config('request.jwt.claim.sub', :'B', false);
select pg_temp.expect_fail($$update joins set status = 'checkedIn' where plan_id = '77777777-7777-4777-8777-777777777776' and user_id = auth.uid()$$, 'check in to a cancelled plan');
delete from joins where plan_id = :'R6' and user_id = auth.uid();
select pg_temp.expect_fail($$insert into joins (plan_id, user_id) values ('77777777-7777-4777-8777-777777777776', auth.uid())$$, 'join a cancelled plan');
select set_config('request.jwt.claim.sub', :'A', false);
select pg_temp.expect_fail($$update plans set host_checked_in_at = now() where id = '77777777-7777-4777-8777-777777777776'$$, 'host checks in to their own cancelled plan');
reset role;
do $$ begin
  if (select cancelled_at from plans where id = '77777777-7777-4777-8777-777777777776') is null then raise exception 'the host should be able to cancel their plan'; end if;
  raise notice 'ok: a host cancels their own plan, and it takes no joins or check-ins after that';
end $$;

-- ---------- the team: disputes, cancelling any plan, deleting an account ----------
set role authenticated;
select set_config('request.jwt.claim.sub', :'B', false);
insert into events (name, props) values ('dispute', jsonb_build_object('planId', :'REAL'));
select pg_temp.expect_fail($$select * from admin_disputes()$$, 'read disputes without being on the team');
select pg_temp.expect_fail($$select admin_cancel_plan('55555555-5555-4555-8555-555555555555')$$, 'cancel any plan without being on the team');
select set_config('request.jwt.claim.sub', :'A', false);
select admin_cancel_plan(:'REAL');
do $$ begin
  if not exists (select 1 from admin_disputes() where person_id = '22222222-2222-4222-8222-222222222222') then raise exception 'the team should see disputes'; end if;
  if (select cancelled_by from plans where id = '55555555-5555-4555-8555-555555555555') <> 'team' then raise exception 'the team should be able to cancel any plan'; end if;
  raise notice 'ok: the team sees disputes and can cancel any plan (the host isn''t blamed)';
end $$;
select admin_delete_person(:'B');
reset role;
do $$ begin
  if exists (select 1 from profiles where id = '22222222-2222-4222-8222-222222222222') or exists (select 1 from auth.users where id = '22222222-2222-4222-8222-222222222222')
  then raise exception 'the team should be able to delete an account'; end if;
  raise notice 'ok: the team can delete an account and everything in it';
end $$;
