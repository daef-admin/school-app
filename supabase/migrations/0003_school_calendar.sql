-- School calendar: holidays and breaks set ahead of time by administration. Run once, after 0002.
-- A teacher can still save attendance inside a break (make-up class); the screen asks them to confirm.
begin;

create table public.school_breaks (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid references public.schools (id),   -- empty = every school; only DAEF admins can set that
  name       text not null check (btrim(name) <> ''),
  starts_on  date not null,
  ends_on    date not null,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index on public.school_breaks (school_id, starts_on);
alter table public.school_breaks enable row level security;
revoke all on public.school_breaks from anon, authenticated;
grant select, insert, update, delete on public.school_breaks to authenticated;
grant all on public.school_breaks to service_role;

create policy read on public.school_breaks for select to authenticated
  using (case when school_id is null then private.is_any_member() else private.is_member(school_id) end);
create policy manage on public.school_breaks for all to authenticated
  using      (case when school_id is null then private.is_org_admin() else private.is_school_admin(school_id) end)
  with check (case when school_id is null then private.is_org_admin() else private.is_school_admin(school_id) end);
create trigger audit after insert or update or delete on public.school_breaks for each row execute function private.audit();

-- Same as 0002, plus the schools this person administers.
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
               'subject', l.subject, 'school', s.name, 'room', c.room, 'time', to_char(c.start_time, 'HH24:MI'))
               order by c.start_time nulls last, c.class_code)
      from public.classes c
      join public.levels l  on l.id = c.level_id
      join public.schools s on s.id = c.school_id
      where c.status = 'active'), '[]'::jsonb));
$$;

-- Same as 0002, plus the break that covers this day, if any.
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
      select jsonb_agg(jsonb_build_object('id', st.id, 'code', st.student_code, 'name', st.full_name,
               'status', a.status, 'notes', a.notes) order by st.full_name, st.student_code)
      from public.enrollments e
      join public.students st on st.id = e.student_id
      left join public.attendance a on a.student_id = e.student_id and a.session_id = (select id from ses)
      where e.class_id = p_class and (e.status = 'active' or a.student_id is not null)), '[]'::jsonb));
$$;

create function public.school_calendar() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'starts_on', b.starts_on, 'ends_on', b.ends_on,
           'school', s.name, 'can_edit', case when b.school_id is null then private.is_org_admin() else private.is_school_admin(b.school_id) end)
           order by b.starts_on, b.name), '[]'::jsonb)
  from public.school_breaks b left join public.schools s on s.id = b.school_id;
$$;

-- Adds a break. If attendance is already saved on those days it adds nothing and returns how many
-- class days there are; the screen shows that and calls again with p_confirm. Nothing is ever erased.
create function public.add_break(p_name text, p_from date, p_to date, p_school uuid default null, p_confirm boolean default false)
returns int language plpgsql security invoker set search_path = '' as $$
declare n int;
begin
  if not (case when p_school is null then private.is_org_admin() else private.is_school_admin(p_school) end) then raise exception 'NO_ACCESS'; end if;
  if nullif(btrim(p_name), '') is null then raise exception 'NAME_REQUIRED'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'BAD_DATES'; end if;
  select count(*) into n from public.class_sessions
  where status = 'held' and session_date between p_from and p_to and (p_school is null or school_id = p_school);
  if n > 0 and not coalesce(p_confirm, false) then return n; end if;
  insert into public.school_breaks (school_id, name, starts_on, ends_on) values (p_school, btrim(p_name), p_from, p_to);
  return 0;
end $$;

create function public.remove_break(p_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.school_breaks where id = p_id;
  if not found then raise exception 'NO_ACCESS'; end if;
end $$;

revoke execute on function public.school_calendar(), public.add_break(text, date, date, uuid, boolean), public.remove_break(uuid) from public, anon;
grant execute on function public.school_calendar(), public.add_break(text, date, date, uuid, boolean), public.remove_break(uuid) to authenticated;

commit;
