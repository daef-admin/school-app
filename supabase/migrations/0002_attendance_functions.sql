-- Attendance screen: four functions. Run once, after 0001_core.sql.
-- They run with the signed-in person's own permissions (security invoker),
-- so the access rules of 0001 decide what each teacher can see and save.
begin;

-- Who is signed in, and which active classes they can use.
create function public.my_classes() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'staff', (select jsonb_build_object('name', t.full_name, 'code', t.staff_code)
              from public.staff t where t.profile_id = auth.uid() and t.active order by t.staff_code limit 1),
    'today', (now() at time zone 'America/Santo_Domingo')::date,
    'classes', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'code', c.class_code, 'level', l.name, 'cefr', l.cefr,
               'subject', l.subject, 'school', s.name, 'room', c.room, 'time', to_char(c.start_time, 'HH24:MI'))
               order by c.start_time nulls last, c.class_code)
      from public.classes c
      join public.levels l  on l.id = c.level_id
      join public.schools s on s.id = c.school_id
      where c.status = 'active'), '[]'::jsonb));
$$;

-- The list for one class and day, with anything already saved.
-- Someone who left the class still shows on a day where they already had a mark.
create function public.attendance_sheet(p_class uuid, p_date date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with ses as (select * from public.class_sessions where class_id = p_class and session_date = p_date)
  select jsonb_build_object(
    'status', (select status from ses),
    'cancel_reason', (select cancel_reason from ses),
    'cancel_notes', (select notes from ses),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object('id', st.id, 'code', st.student_code, 'name', st.full_name,
               'status', a.status, 'notes', a.notes) order by st.full_name, st.student_code)
      from public.enrollments e
      join public.students st on st.id = e.student_id
      left join public.attendance a on a.student_id = e.student_id and a.session_id = (select id from ses)
      where e.class_id = p_class and (e.status = 'active' or a.student_id is not null)), '[]'::jsonb));
$$;

-- Saves the whole class at once: all of it or none of it. Saving again corrects, never duplicates.
create function public.save_attendance(p_class uuid, p_date date, p_marks jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare v_school uuid; v_session uuid;
begin
  select school_id into v_school from public.classes where id = p_class;
  if v_school is null then raise exception 'NO_ACCESS'; end if;
  if p_date is null or p_date > (now() at time zone 'America/Santo_Domingo')::date then raise exception 'FUTURE_DATE'; end if;
  if jsonb_array_length(p_marks) = 0 or exists (
    select 1 from public.enrollments e where e.class_id = p_class and e.status = 'active'
      and not exists (select 1 from jsonb_array_elements(p_marks) m
                      where (m ->> 'student')::uuid = e.student_id and m ->> 'status' is not null))
  then raise exception 'UNMARKED_STUDENTS'; end if;

  insert into public.class_sessions (school_id, class_id, session_date, status)
  values (v_school, p_class, p_date, 'held')
  on conflict (class_id, session_date) do update set status = 'held', cancel_reason = null, notes = null
  returning id into v_session;

  insert into public.attendance (session_id, student_id, class_id, status, notes)
  select v_session, (m ->> 'student')::uuid, p_class, (m ->> 'status')::public.attendance_status,
         case when m ->> 'status' in ('late', 'absent_excused') then nullif(btrim(m ->> 'notes'), '') end
  from jsonb_array_elements(p_marks) m
  on conflict (session_id, student_id) do update set status = excluded.status, notes = excluded.notes;
end $$;

-- "Hoy no hubo clase". The day stops counting for everyone.
create function public.cancel_class_day(p_class uuid, p_date date, p_reason text, p_notes text default null) returns void
language plpgsql security invoker set search_path = '' as $$
declare v_school uuid;
begin
  select school_id into v_school from public.classes where id = p_class;
  if v_school is null then raise exception 'NO_ACCESS'; end if;
  if p_date is null or p_date > (now() at time zone 'America/Santo_Domingo')::date then raise exception 'FUTURE_DATE'; end if;
  if nullif(btrim(p_reason), '') is null then raise exception 'REASON_REQUIRED'; end if;
  insert into public.class_sessions (school_id, class_id, session_date, status, cancel_reason, notes)
  values (v_school, p_class, p_date, 'cancelled', btrim(p_reason), nullif(btrim(p_notes), ''))
  on conflict (class_id, session_date) do update
    set status = 'cancelled', cancel_reason = excluded.cancel_reason, notes = excluded.notes;
end $$;

revoke execute on function public.my_classes(), public.attendance_sheet(uuid, date),
  public.save_attendance(uuid, date, jsonb), public.cancel_class_day(uuid, date, text, text) from public, anon;
grant execute on function public.my_classes(), public.attendance_sheet(uuid, date),
  public.save_attendance(uuid, date, jsonb), public.cancel_class_day(uuid, date, text, text) to authenticated;

commit;
