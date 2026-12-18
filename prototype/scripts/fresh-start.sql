-- One-off: make the live database ready for real people (run once, by the team).
-- Keeps every real account, profile, photo and block. Removes the Demo Day accounts (Alex, Bea), the demo
-- people and everything from testing: plans (demo and real), joins, ratings, chat, meet codes, meetings and
-- analytics events. Everyone starts again as "New".
begin;
create temp table gone on commit drop as
  select id from auth.users where email in ('demo.alex@example.com', 'demo.bea@example.com');
delete from public.profiles where id in (select id from gone);      -- and everything they made
delete from auth.users where id in (select id from gone);
delete from public.profiles where is_demo;                           -- demo people, their plans and archived copies
delete from public.plans;                                            -- every remaining plan, with joins, ratings, chat, codes, meetings
delete from public.events;                                           -- analytics and reports from testing
commit;
select (select count(*) from public.profiles) as people, (select count(*) from auth.users) as logins,
       (select count(*) from public.plans) as plans, (select count(*) from public.joins) as joins,
       (select count(*) from public.ratings) as ratings, (select count(*) from public.messages) as messages,
       (select count(*) from public.events) as events, (select count(*) from public.blocks) as blocks;
