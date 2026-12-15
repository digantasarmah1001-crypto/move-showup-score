-- Reports: "Report" on a plan is stored as an event; the team sees the list on the analytics page.
create function public.admin_reports(p_days int default 30)
returns table (at timestamptz, plan_title text, plan_id uuid, reported_by text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from profiles where id = auth.uid() and is_admin) then
    raise exception 'Only the MOVE! team can see reports';
  end if;
  return query
    select e.at, coalesce(p.title, '(plan removed)'), p.id, r.name
    from events e
    join profiles r on r.id = e.user_id
    left join plans p on p.id::text = e.props->>'planId'
    where e.name = 'report' and e.at > now() - make_interval(days => p_days)
    order by e.at desc
    limit 100;
end $$;
revoke execute on function public.admin_reports(int) from public, anon;
grant execute on function public.admin_reports(int) to authenticated;
