-- Attendance report for one class and any range of dates. Run once, after 0003.
begin;

alter table public.classes add column end_time time;
alter table public.classes add constraint classes_hours check (end_time > start_time);

-- Same as 0003, plus the time each class ends.
create or replace function public.my_classes() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'staff', (select jsonb_build_object('name', t.full_name, 'code', t.staff_code)
              from public.staff t where t.profile_id = auth.uid() and t.active order by t.staff_code limit 1),
    'today', (now() at time zone 'America/Santo_Domingo')::date,
    'admin_all', private.is_org_admin(),
    'admin_schools', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name)
                               from public.schools s where s.active and private.is_school_admin(s.id)), '[]'::jsonb),
    'classes', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'code', c.class_code, 'level', l.name, 'cefr', l.cefr,
               'subject', l.subject, 'school', s.name, 'room', c.room, 'time', to_char(c.start_time, 'HH24:MI'),
               'end_time', to_char(c.end_time, 'HH24:MI'), 'teacher', t.full_name)
               order by c.start_time nulls last, c.class_code)
      from public.classes c
      join public.levels l  on l.id = c.level_id
      join public.schools s on s.id = c.school_id
      left join public.staff t on t.id = c.lead_staff_id
      where c.status = 'active'), '[]'::jsonb));
$$;

-- Only days with attendance saved count. Runs with the reader's own permissions.
create function public.attendance_report(p_class uuid, p_from date, p_to date) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
begin
  if not exists (select 1 from public.classes where id = p_class) then raise exception 'NO_ACCESS'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'BAD_DATES'; end if;
  return (
    with ses as (
      select id, session_date, status from public.class_sessions where class_id = p_class and session_date between p_from and p_to
    ), marks as (
      select s.session_date, a.student_id, a.status, a.notes from ses s join public.attendance a on a.session_id = s.id where s.status = 'held'
    )
    select jsonb_build_object(
      'cancelled', (select count(*) from ses where status = 'cancelled'),
      'days', coalesce((select jsonb_agg(jsonb_build_object('date', d.session_date, 'attended', d.attended, 'total', d.total) order by d.session_date)
        from (select session_date, count(*) filter (where status in ('present', 'late')) as attended, count(*) as total
              from marks group by session_date) d), '[]'::jsonb),
      'students', coalesce((select jsonb_agg(jsonb_build_object('code', st.student_code, 'name', st.full_name,
          'present', r.present, 'late', r.late, 'excused', r.excused, 'unexcused', r.unexcused, 'notes', r.notes) order by st.full_name, st.student_code)
        from (select student_id,
                count(*) filter (where status = 'present') as present, count(*) filter (where status = 'late') as late,
                count(*) filter (where status = 'absent_excused') as excused, count(*) filter (where status = 'absent_unexcused') as unexcused,
                string_agg(notes, '; ' order by session_date) as notes
              from marks group by student_id) r
        join public.students st on st.id = r.student_id), '[]'::jsonb)));
end $$;

revoke execute on function public.attendance_report(uuid, date, date) from public, anon;
grant execute on function public.attendance_report(uuid, date, date) to authenticated;

commit;
