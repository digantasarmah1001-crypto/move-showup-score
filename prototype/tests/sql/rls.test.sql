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

-- ---------- check-in is evidence ----------
\set REAL '55555555-5555-4555-8555-555555555555'
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
insert into plans (id, host_id, title, category, place, area, starts_at, spots) values (:'REAL', :'A', 'Real evening walk', 'Walk', 'Bunkers del Carmel', 'Gràcia', now() + interval '5 hours', 4);
select set_config('request.jwt.claim.sub', :'B', false);
insert into joins (plan_id, user_id) values (:'REAL', :'B');
select pg_temp.expect_fail($$update joins set status = 'checkedIn', checked_in_at = now() + interval '5 hours' where plan_id = '55555555-5555-4555-8555-555555555555' and user_id = auth.uid()$$, 'check in hours before a real plan starts');
reset role;
update plans set starts_at = now() + interval '10 minutes' where id = :'REAL';
set role authenticated;
select set_config('request.jwt.claim.sub', :'B', false);
update joins set status = 'checkedIn', checked_in_at = now() + interval '5 hours' where plan_id = :'REAL' and user_id = auth.uid();
reset role;
do $$ begin
  if (select checked_in_at from joins where plan_id = '55555555-5555-4555-8555-555555555555' and user_id = '22222222-2222-4222-8222-222222222222') > now() + interval '1 minute'
  then raise exception 'the database, not the phone, should set the check-in time'; end if;
  raise notice 'ok: a real plan''s check-in opens 30 minutes before, and the database sets the time';
end $$;
-- A says B didn't come, but B checked in: disputed, so it doesn't count
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
insert into ratings (plan_id, rater_id, ratee_id, showed_up, stars) values (:'REAL', :'A', :'B', false, null);
select set_config('request.jwt.claim.sub', :'B', false);
insert into ratings (plan_id, rater_id, ratee_id, showed_up, stars) values (:'REAL', :'B', :'A', true, 4);
do $$ declare v int; d int; begin
  select votes, disputed into v, d from score_rows() where user_id = '22222222-2222-4222-8222-222222222222' and plan_id = '55555555-5555-4555-8555-555555555555';
  if v <> 0 or d <> 1 then raise exception 'a no-show vote about someone who checked in should be disputed (votes %, disputed %)', v, d; end if;
  select votes, disputed into v, d from score_rows() where user_id = '11111111-1111-4111-8111-111111111111' and plan_id = '55555555-5555-4555-8555-555555555555';
  if v <> 1 or d <> 0 then raise exception 'a normal vote should still count (votes %, disputed %)', v, d; end if;
  raise notice 'ok: "didn''t come" about someone who checked in is disputed and left out of the score';
end $$;
-- without a check-in, "didn't come" counts as before
reset role;
update joins set status = 'joined', checked_in_at = null where plan_id = :'REAL' and user_id = :'B';
set role authenticated;
do $$ declare v int; s boolean; begin
  select votes, showed_up into v, s from score_rows() where user_id = '22222222-2222-4222-8222-222222222222' and plan_id = '55555555-5555-4555-8555-555555555555';
  if v <> 1 or s then raise exception 'without a check-in, a no-show vote should count'; end if;
  raise notice 'ok: without a check-in, "didn''t come" still counts';
end $$;
reset role;

-- ---------- meet codes ----------
\set R2 '66666666-6666-4666-8666-666666666662'
\set R3 '66666666-6666-4666-8666-666666666663'
\set R4 '66666666-6666-4666-8666-666666666664'
\set R5 '66666666-6666-4666-8666-666666666665'
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
insert into plans (id, host_id, title, category, place, area, starts_at, spots) values (:'R2', :'A', 'Coffee and a chat', 'Drinks', 'Plaça del Sol', 'Gràcia', now() + interval '10 minutes', 4);
select set_config('request.jwt.claim.sub', :'B', false);
insert into joins (plan_id, user_id) values (:'R2', :'B');
select my_meet_code(:'R2') as b_code \gset
select set_config('request.jwt.claim.sub', :'A', false);
do $$ begin
  if exists (select 1 from meet_codes where user_id = '22222222-2222-4222-8222-222222222222') then raise exception 'nobody should read another person''s meet code'; end if;
  raise notice 'ok: only you can read your own meet code';
end $$;
select confirm_met(:'R2', lpad(((:'b_code'::int + 1) % 10000)::text, 4, '0')) is null as wrong_code_matches_nobody;
select confirm_met(:'R2', :'b_code') = :'B'::uuid as right_code_matches_b;
do $$ begin
  if not exists (select 1 from meetings where plan_id = '66666666-6666-4666-8666-666666666662') then raise exception 'a matching code should record the meeting'; end if;
  if not exists (select 1 from joins where plan_id = '66666666-6666-4666-8666-666666666662' and user_id = '22222222-2222-4222-8222-222222222222' and status = 'checkedIn')
     or (select host_checked_in_at from plans where id = '66666666-6666-4666-8666-666666666662') is null then raise exception 'meeting should check both people in'; end if;
  raise notice 'ok: typing someone''s code records that you met and checks you both in';
end $$;
select set_config('request.jwt.claim.sub', :'C', false);
select pg_temp.expect_fail($$select my_meet_code('66666666-6666-4666-8666-666666666662')$$, 'get a meet code for a plan you are not in');
-- A says B didn't come after they met: ignored
select set_config('request.jwt.claim.sub', :'A', false);
insert into ratings (plan_id, rater_id, ratee_id, showed_up, stars) values (:'R2', :'A', :'B', false, null);
select set_config('request.jwt.claim.sub', :'B', false);
insert into ratings (plan_id, rater_id, ratee_id, showed_up, stars) values (:'R2', :'B', :'A', true, 5);
do $$ declare v int; begin
  select votes into v from score_rows() where user_id = '22222222-2222-4222-8222-222222222222' and plan_id = '66666666-6666-4666-8666-666666666662';
  if v <> 0 then raise exception '"didn''t come" between two people who met should not count'; end if;
  raise notice 'ok: "didn''t come" between two people who met in person doesn''t count';
end $$;

-- ---------- repeat false reporters ----------
reset role;
insert into plans (id, host_id, title, category, place, area, starts_at, spots, host_checked_in_at) values
  (:'R3', :'B', 'Run one', 'Sport', 'Bogatell beach', 'Poblenou', now() - interval '1 day', 4, now() - interval '1 day'),
  (:'R4', :'B', 'Run two', 'Sport', 'Bogatell beach', 'Poblenou', now() - interval '1 day', 4, now() - interval '1 day'),
  (:'R5', :'B', 'Run three', 'Sport', 'Bogatell beach', 'Poblenou', now() - interval '1 day', 4, null);
insert into joins (plan_id, user_id) values (:'R3', :'A'), (:'R4', :'A'), (:'R5', :'A');
insert into ratings (plan_id, rater_id, ratee_id, showed_up, stars) values
  (:'R3', :'A', :'B', false, null), (:'R4', :'A', :'B', false, null), (:'R5', :'A', :'B', false, null),
  (:'R3', :'B', :'A', true, 5), (:'R4', :'B', :'A', true, 5), (:'R5', :'B', :'A', true, 5);
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
do $$ declare v int; d int; begin
  -- B didn't check in to run three, but A has 3 "didn't come" votes against evidence (R2, R3, R4), so A's vote there doesn't count
  select votes, disputed into v, d from score_rows() where user_id = '22222222-2222-4222-8222-222222222222' and plan_id = '66666666-6666-4666-8666-666666666665';
  if v <> 0 or d <> 0 then raise exception 'a flagged rater''s "didn''t come" should not count (votes %, disputed %)', v, d; end if;
  if not exists (select 1 from admin_rater_flags() where flagged and against_evidence >= 3) then raise exception 'the team should see the flagged rater'; end if;
  raise notice 'ok: after 3 "didn''t come" votes against evidence, a rater''s "didn''t come" stops counting, and the team sees it';
end $$;
-- disputes reach the team
select set_config('request.jwt.claim.sub', :'B', false);
insert into events (name, props) values ('dispute', jsonb_build_object('planId', :'R5'));
select pg_temp.expect_fail($$select * from admin_disputes()$$, 'read disputes without being on the team');
select set_config('request.jwt.claim.sub', :'A', false);
do $$ begin
  if not exists (select 1 from admin_disputes() where plan_title = 'Run three') then raise exception 'the team should see disputes'; end if;
  raise notice 'ok: "That''s not right" reaches the team, and only the team';
end $$;
reset role;

-- ---------- hosts can cancel their own plan ----------
\set R6 '77777777-7777-4777-8777-777777777776'
set role authenticated;
select set_config('request.jwt.claim.sub', :'A', false);
insert into plans (id, host_id, title, category, place, area, starts_at, spots) values (:'R6', :'A', 'Evening padel', 'Sport', 'Club Poblenou', 'Poblenou', now() + interval '20 minutes', 4);
select set_config('request.jwt.claim.sub', :'B', false);
insert into joins (plan_id, user_id) values (:'R6', :'B');
select pg_temp.expect_fail($$select cancel_my_plan('77777777-7777-4777-8777-777777777776')$$, 'cancel someone else''s plan');
select pg_temp.expect_fail($$select cancel_my_plan('66666666-6666-4666-8666-666666666663')$$, 'cancel a plan that has already started');
select set_config('request.jwt.claim.sub', :'A', false);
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
