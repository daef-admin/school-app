-- Private photo storage for employees and students. Run once, after 0007_classes.sql.
--
-- What this file enforces:
--   * The photos live in a private bucket: a link alone never opens one, the person must be signed in.
--   * A photo follows the same rule as the person's name: an employee's is seen by their school,
--     a student's only by the administration and the teachers of that student.
--   * Only the school's administration adds, changes or removes photos.
--   * Every file is named school/kind/person/random.jpg, so its name says whose it is, and a new
--     photo is always a new file.
-- Not here yet: photos and evidence files sent with a job application (they come with the public form).
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 1048576, array['image/jpeg']);

-- ---------- Who may do what with a file ----------
create function private.photo_name_ok(p_name text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/(staff|student)/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg$', false) $$;

-- The person in the file name exists in that school, and this user administers it.
create function private.can_manage_photo(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid; v_person uuid;
begin
  if not private.photo_name_ok(p_name) then return false; end if;
  v_school := split_part(p_name, '/', 1)::uuid;
  v_person := split_part(p_name, '/', 3)::uuid;
  if not private.is_school_admin(v_school) then return false; end if;
  if split_part(p_name, '/', 2) = 'staff' then return exists (select 1 from public.staff where id = v_person and school_id = v_school); end if;
  return exists (select 1 from public.students where id = v_person and school_id = v_school);
end $$;

create function private.photo_in_use(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where photo_path = p_name) or exists (select 1 from public.students where photo_path = p_name) $$;

-- Teachers see only the photo in use today, never an old one.
create function private.can_see_photo(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if private.can_manage_photo(p_name) then return true; end if;
  if not private.photo_name_ok(p_name) then return false; end if;
  return exists (select 1 from public.staff t where t.photo_path = p_name and private.is_member(t.school_id))
      or exists (select 1 from public.students s where s.photo_path = p_name and private.teaches_student(s.id));
end $$;

create policy photos_read   on storage.objects for select to authenticated using (bucket_id = 'photos' and private.can_see_photo(name));
create policy photos_add    on storage.objects for insert to authenticated with check (bucket_id = 'photos' and private.can_manage_photo(name));
create policy photos_remove on storage.objects for delete to authenticated using (bucket_id = 'photos' and private.can_manage_photo(name) and not private.photo_in_use(name));

-- ---------- The photo written in a person's record is always their own ----------
create function private.check_photo() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.photo_path is not null and (not private.photo_name_ok(new.photo_path)
     or new.photo_path not like concat(new.school_id, '/', tg_argv[0], '/', new.id, '/%')) then
    raise exception 'BAD_PHOTO';
  end if;
  return new;
end $$;
create trigger check_photo before insert or update of photo_path on public.staff    for each row execute function private.check_photo('staff');
create trigger check_photo before insert or update of photo_path on public.students for each row execute function private.check_photo('student');
create index on public.staff (photo_path) where photo_path is not null;
create index on public.students (photo_path) where photo_path is not null;

-- Puts an uploaded photo on a person, or takes it off (p_path empty). Returns the photo it replaces,
-- so the screen can delete that file.
create function public.set_photo(p_kind text, p_person uuid, p_path text default null) returns text
language plpgsql security definer set search_path = '' as $$
declare v_school uuid; v_old text;
begin
  if p_kind = 'staff' then select school_id, photo_path into v_school, v_old from public.staff where id = p_person for update;
  elsif p_kind = 'student' then select school_id, photo_path into v_school, v_old from public.students where id = p_person for update;
  end if;
  if v_school is null or not private.is_school_admin(v_school) then raise exception 'NO_ACCESS'; end if;
  if p_path is not null and not exists (select 1 from storage.objects where bucket_id = 'photos' and name = p_path) then raise exception 'BAD_PHOTO'; end if;
  if p_kind = 'staff' then update public.staff set photo_path = p_path where id = p_person;
  else update public.students set photo_path = p_path where id = p_person;
  end if;
  return nullif(v_old, p_path);
end $$;

-- ---------- Who may call what ----------
revoke execute on function private.photo_name_ok(text), private.can_manage_photo(text), private.photo_in_use(text), private.can_see_photo(text), private.check_photo() from public;
grant execute on function private.photo_name_ok(text), private.can_manage_photo(text), private.photo_in_use(text), private.can_see_photo(text) to authenticated;
revoke execute on function public.set_photo(text, uuid, text) from public, anon;
grant execute on function public.set_photo(text, uuid, text) to authenticated;

-- ---------- The same lists as before, now with each person's photo ----------
create or replace function public.my_classes() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with mine as (
    select c.status, c.start_time, c.class_code, jsonb_build_object('id', c.id, 'code', c.class_code, 'level', l.name, 'cefr', l.cefr,
             'subject', l.subject, 'school', s.name, 'room', c.room, 'time', to_char(c.start_time, 'HH24:MI'),
             'end_time', to_char(c.end_time, 'HH24:MI'), 'teacher', t.full_name) as j
    from public.classes c
    join public.levels l  on l.id = c.level_id
    join public.schools s on s.id = c.school_id
    left join public.staff t on t.id = c.lead_staff_id
    where c.status in ('active', 'completed')
  )
  select jsonb_build_object(
    'staff', (select jsonb_build_object('name', t.full_name, 'code', t.staff_code, 'photo', t.photo_path)
              from public.staff t where t.profile_id = auth.uid() and t.active order by t.staff_code limit 1),
    'today', private.today(),
    'admin_all', private.is_org_admin(),
    'admin_schools', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name)
                               from public.schools s where s.active and private.is_school_admin(s.id)), '[]'::jsonb),
    'classes', coalesce((select jsonb_agg(j order by start_time nulls last, class_code) from mine where status = 'active'), '[]'::jsonb),
    'closed', coalesce((select jsonb_agg(j order by class_code) from mine where status = 'completed'), '[]'::jsonb));
$$;

create or replace function public.attendance_sheet(p_class uuid, p_date date) returns jsonb
language sql stable security invoker set search_path = '' as $$
  with ses as (select * from public.class_sessions where class_id = p_class and session_date = p_date)
  select jsonb_build_object(
    'status', (select status from ses),
    'cancel_reason', (select cancel_reason from ses),
    'cancel_notes', (select notes from ses),
    'break', (select jsonb_build_object('name', b.name, 'starts_on', b.starts_on, 'ends_on', b.ends_on)
              from public.school_breaks b join public.classes c on c.id = p_class
              where p_date between b.starts_on and b.ends_on and (b.school_id is null or b.school_id = c.school_id)
              order by b.ends_on desc limit 1),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object('id', st.id, 'code', st.student_code, 'name', st.full_name, 'photo', st.photo_path,
               'status', a.status, 'notes', a.notes) order by st.full_name, st.student_code)
      from public.enrollments e
      join public.students st on st.id = e.student_id
      left join public.attendance a on a.student_id = e.student_id and a.session_id = (select id from ses)
      where e.class_id = p_class and (e.status = 'active' or a.student_id is not null)), '[]'::jsonb));
$$;

create or replace function public.staff_directory() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.staff_code, 'name', t.full_name, 'photo', t.photo_path, 'job', t.job_title,
           'school', s.name, 'school_id', s.id, 'active', t.active, 'teaches', t.teaches, 'access', p.access,
           'has_account', t.profile_id is not null, 'ended_on', p.ended_on,
           'classes', (select count(*) from public.class_teachers ct join public.classes c on c.id = ct.class_id
                       where ct.staff_id = t.id and c.status in ('planned', 'active')))
           order by s.name, t.full_name, t.staff_code), '[]'::jsonb)
  from public.staff t join public.schools s on s.id = t.school_id left join public.staff_private p on p.staff_id = t.id
  where private.is_school_admin(t.school_id);
$$;

create or replace function public.class_board() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'schools', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'name', s.name, 'rooms', s.rooms, 'seats', s.class_seats,
        'slots', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'days', to_jsonb(x.days), 'time', to_char(x.start_time, 'HH24:MI'),
                    'end_time', to_char(x.end_time, 'HH24:MI')) order by x.position, x.name)
                  from public.class_slots x where x.school_id = s.id), '[]'::jsonb)) order by s.code <> 'POP', s.name)
      from public.schools s where s.active and private.is_school_admin(s.id)), '[]'::jsonb),
    'levels', (select jsonb_agg(jsonb_build_object('id', l.id, 'code', l.code, 'name', l.name, 'subject', l.subject, 'cefr', l.cefr) order by l.position) from public.levels l),
    'teachers', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'school_id', t.school_id, 'code', t.staff_code, 'name', t.full_name, 'photo', t.photo_path) order by t.full_name, t.staff_code)
      from public.staff t where t.active and t.teaches and private.is_school_admin(t.school_id)), '[]'::jsonb),
    'classes', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'school_id', c.school_id, 'code', c.class_code, 'level_id', c.level_id, 'slot_id', c.slot_id,
        'room', c.room, 'capacity', c.capacity, 'starts_on', c.starts_on, 'teacher_id', c.lead_staff_id, 'teacher', t.full_name, 'teacher_photo', t.photo_path,
        'teacher_active', coalesce(t.active, false), 'taken', private.seats_taken(c.id),
        'waiting', (select count(*) from public.class_waitlist w where w.class_id = c.id)) order by c.room, c.class_code)
      from public.classes c left join public.staff t on t.id = c.lead_staff_id
      where c.status in ('planned', 'active') and private.is_school_admin(c.school_id)), '[]'::jsonb));
$$;

create or replace function public.class_list(p_class uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path) order by s.full_name, s.student_code)
      from public.enrollments e join public.students s on s.id = e.student_id where e.class_id = c.id and e.status = 'active'), '[]'::jsonb),
    'waiting', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path,
        'busy', private.student_clash(s.id, c.id, c.slot_id)) order by w.created_at)
      from public.class_waitlist w join public.students s on s.id = w.student_id where w.class_id = c.id), '[]'::jsonb),
    'left', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path, 'reason', e.status_reason, 'on', e.ended_on,
        'busy', private.student_clash(s.id, c.id, c.slot_id)) order by e.ended_on desc nulls last, s.full_name)
      from public.enrollments e join public.students s on s.id = e.student_id
      where e.class_id = c.id and e.status = 'withdrawn'), '[]'::jsonb))
  from public.classes c where c.id = p_class and private.is_school_admin(c.school_id);
$$;

create or replace function public.class_candidates(p_class uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path,
           'waiting', exists (select 1 from public.class_waitlist w where w.class_id = c.id and w.student_id = s.id),
           'busy', private.student_clash(s.id, c.id, c.slot_id)) order by s.full_name, s.student_code), '[]'::jsonb)
  from public.classes c join public.students s on s.school_id = c.school_id and s.status = 'active'
  where c.id = p_class and private.is_school_admin(c.school_id)
    and not exists (select 1 from public.enrollments e where e.class_id = c.id and e.student_id = s.id and e.status = 'active');
$$;

commit;
