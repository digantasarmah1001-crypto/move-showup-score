-- Removes the accounts the live test creates (move.test.*@example.com) and everything they made.
delete from public.profiles where id in (select id from auth.users where email like 'move.test.%@example.com');
delete from auth.users where email like 'move.test.%@example.com';
select (select count(*) from auth.users) accounts_left, (select count(*) from public.profiles where not is_demo) real_profiles_left;
