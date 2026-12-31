-- Classes screen: levels, shifts (tandas), rooms, seats, waiting list. Run once, after 0006_interview_note.sql.
--
-- What this file enforces:
--   * Classes, their teachers and their lists only change through the functions below. Each one checks
--     that the person administers that school, and locks the school so two people cannot take the last seat.
--   * A room or a teacher holds one class at a time.
--   * A student has at most one English class and one technology class, and never two at the same hour.
--   * No class goes over its seats. Leaving frees the seat; attendance is never erased.
begin;

-- ---------- Levels ----------
insert into public.levels (code, name, subject, cefr, position) values
  ('SED', 'SEED!', 'English', 'Pre-A1.1', 1),
  ('GRM', 'GERM!', 'English', 'Pre-A1.2', 2),
  ('EXI', 'Excel Intermedio', 'Tecnología', null, 8),
  ('EXA', 'Excel Avanzado', 'Tecnología', null, 9),
  ('GED', 'Gestión de Documentos', 'Tecnología', null, 11),
  ('SIU', 'Seguridad Informática', 'Tecnología', null, 12);
update public.levels l set position = v.p
  from (values ('SPR', 3), ('RTS', 4), ('STM', 5), ('BUD', 6), ('EXB', 7), ('MPC', 10)) as v(c, p) where l.code = v.c;
update public.levels set name = 'Presentación y Canva' where code = 'MPC';

-- ---------- What each school has. La Vega decides its own later ----------
alter table public.schools add column rooms int not null default 0 check (rooms between 0 and 60);
alter table public.schools add column class_seats int check (class_seats > 0);
update public.schools set rooms = 6, class_seats = 15 where code = 'POP';

create table public.class_slots (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references public.schools (id),
  name       text not null,
  kind       text not null,                 -- Diaria, Viernes, Sabatina
  days       int[] not null check (cardinality(days) > 0 and days <@ array[1,2,3,4,5,6,7]),  -- 1 = Monday
  start_time time not null,
  end_time   time not null,
  position   int not null default 0,
  check (end_time > start_time),
  unique (school_id, name),
  unique (id, school_id)
);
insert into public.class_slots (school_id, name, kind, days, start_time, end_time, position)
select s.id, v.name, v.kind, v.days, v.a::time, v.b::time, v.pos
from public.schools s, (values
  ('Diaria, 1.ª tanda', 'Diaria',   array[1,2,3,4], '18:00', '19:15', 1),
  ('Diaria, 2.ª tanda', 'Diaria',   array[1,2,3,4], '19:15', '20:30', 2),
  ('Viernes',           'Viernes',  array[5],       '18:00', '20:00', 3),
  ('Sabatina',          'Sabatina', array[6],       '08:00', '12:00', 4)) as v(name, kind, days, a, b, pos)
where s.code = 'POP';

alter table public.classes add column slot_id uuid;
alter table public.classes add column closed_on date;
alter table public.classes add foreign key (slot_id, school_id) references public.class_slots (id, school_id);
create index on public.classes (school_id, slot_id);
-- Classes made before this screen: join them to their shift when the hour says which one it is.
update public.classes c set slot_id = x.id
  from public.class_slots x
  where x.school_id = c.school_id and x.start_time = c.start_time and x.kind = c.schedule;

update public.classes c set capacity = s.class_seats from public.schools s where s.id = c.school_id and c.capacity is null;
update public.classes set room = 'Salón ' || substring(room from '([0-9]+)$')::int where room ~* '^(sal[oó]n|aula) *[0-9]{1,2}$';

create table public.class_waitlist (
  class_id   uuid not null,
  student_id uuid not null,
  school_id  uuid not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (class_id, student_id),
  foreign key (class_id, school_id)   references public.classes (id, school_id)  on delete cascade,
  foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade
);
create index on public.class_waitlist (student_id);

-- ---------- Access ----------
alter table public.class_slots    enable row level security;
alter table public.class_waitlist enable row level security;
revoke all on public.class_slots, public.class_waitlist from anon, authenticated;
grant select on public.class_slots, public.class_waitlist to authenticated;
grant all on public.class_slots, public.class_waitlist to service_role;
create policy read on public.class_slots    for select to authenticated using (private.is_member(school_id));
create policy read on public.class_waitlist for select to authenticated using (private.is_school_admin(school_id));
-- From here on, nobody writes these tables by hand: only the functions below do.
revoke insert, update, delete on public.classes, public.class_teachers, public.enrollments from authenticated;
create trigger audit after insert or update or delete on public.classes        for each row execute function private.audit();
create trigger audit after insert or update or delete on public.class_slots    for each row execute function private.audit();
create trigger audit after insert or update or delete on public.class_waitlist for each row execute function private.audit();

-- ---------- Helpers ----------
create function private.today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'America/Santo_Domingo')::date $$;

create function private.slots_overlap(a uuid, b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.class_slots x, public.class_slots y
    where x.id = a and y.id = b and x.days && y.days and x.start_time < y.end_time and y.start_time < x.end_time) $$;

-- Why a student cannot be in a class: the class they already have in that subject or at that hour.
create function private.student_clash(p_student uuid, p_class uuid, p_slot uuid, p_except uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('level', l.name, 'subject', l.subject, 'slot', x.name, 'same_subject', l.subject = mine.subject)
  from public.enrollments e
  join public.classes c on c.id = e.class_id and c.status in ('planned', 'active')
  join public.levels l  on l.id = c.level_id
  left join public.class_slots x on x.id = c.slot_id
  join public.classes me on me.id = p_class
  join public.levels mine on mine.id = me.level_id
  where e.student_id = p_student and e.status = 'active' and c.id <> p_class and c.id is distinct from p_except
    and (l.subject = mine.subject or private.slots_overlap(c.slot_id, p_slot))
  order by l.subject = mine.subject desc limit 1 $$;

create function private.seats_taken(p_class uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.enrollments where class_id = p_class and status = 'active' $$;

-- The open class, if this person administers it. Locks the school until the change is done.
create function private.open_class(p_class uuid) returns public.classes
language plpgsql security definer set search_path = '' as $$
declare c public.classes;
begin
  select * into c from public.classes where id = p_class;
  if c.id is null or not private.is_school_admin(c.school_id) then raise exception 'NO_ACCESS'; end if;
  perform 1 from public.schools where id = c.school_id for no key update;
  select * into c from public.classes where id = p_class;
  if c.status not in ('planned', 'active') then raise exception 'CLASS_CLOSED'; end if;
  return c;
end $$;

-- Gives one seat, with every rule checked. p_from is the class the student is leaving, when moving.
create function private.give_seat(c public.classes, p_student uuid, p_from uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text; k jsonb;
begin
  select full_name into v_name from public.students where id = p_student and school_id = c.school_id and status = 'active';
  if v_name is null then raise exception 'NO_ACCESS'; end if;
  if exists (select 1 from public.enrollments where class_id = c.id and student_id = p_student and status = 'active') then return; end if;
  if private.seats_taken(c.id) >= coalesce(c.capacity, 0) then raise exception 'CLASS_FULL'; end if;
  k := private.student_clash(p_student, c.id, c.slot_id, p_from);
  if k is not null then raise exception 'STUDENT_BUSY|% ya está en %.', v_name, concat_ws(', ', k ->> 'level', k ->> 'slot'); end if;
  insert into public.enrollments (school_id, class_id, student_id, enrolled_on) values (c.school_id, c.id, p_student, private.today())
  on conflict (class_id, student_id) do update set status = 'active', ended_on = null, status_reason = null;
  delete from public.class_waitlist where class_id = c.id and student_id = p_student;
end $$;

-- ---------- What the screen reads ----------
create function public.class_board() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'schools', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.code, 'name', s.name, 'rooms', s.rooms, 'seats', s.class_seats,
        'slots', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'days', to_jsonb(x.days), 'time', to_char(x.start_time, 'HH24:MI'),
                    'end_time', to_char(x.end_time, 'HH24:MI')) order by x.position, x.name)
                  from public.class_slots x where x.school_id = s.id), '[]'::jsonb)) order by s.code <> 'POP', s.name)
      from public.schools s where s.active and private.is_school_admin(s.id)), '[]'::jsonb),
    'levels', (select jsonb_agg(jsonb_build_object('id', l.id, 'code', l.code, 'name', l.name, 'subject', l.subject, 'cefr', l.cefr) order by l.position) from public.levels l),
    'teachers', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'school_id', t.school_id, 'code', t.staff_code, 'name', t.full_name) order by t.full_name, t.staff_code)
      from public.staff t where t.active and t.teaches and private.is_school_admin(t.school_id)), '[]'::jsonb),
    'classes', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'school_id', c.school_id, 'code', c.class_code, 'level_id', c.level_id, 'slot_id', c.slot_id,
        'room', c.room, 'capacity', c.capacity, 'starts_on', c.starts_on, 'teacher_id', c.lead_staff_id, 'teacher', t.full_name,
        'teacher_active', coalesce(t.active, false), 'taken', private.seats_taken(c.id),
        'waiting', (select count(*) from public.class_waitlist w where w.class_id = c.id)) order by c.room, c.class_code)
      from public.classes c left join public.staff t on t.id = c.lead_staff_id
      where c.status in ('planned', 'active') and private.is_school_admin(c.school_id)), '[]'::jsonb));
$$;

-- One class: who is in, who waits, who left.
create function public.class_list(p_class uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name) order by s.full_name, s.student_code)
      from public.enrollments e join public.students s on s.id = e.student_id where e.class_id = c.id and e.status = 'active'), '[]'::jsonb),
    'waiting', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name,
        'busy', private.student_clash(s.id, c.id, c.slot_id)) order by w.created_at)
      from public.class_waitlist w join public.students s on s.id = w.student_id where w.class_id = c.id), '[]'::jsonb),
    'left', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'reason', e.status_reason, 'on', e.ended_on,
        'busy', private.student_clash(s.id, c.id, c.slot_id)) order by e.ended_on desc nulls last, s.full_name)
      from public.enrollments e join public.students s on s.id = e.student_id
      where e.class_id = c.id and e.status = 'withdrawn'), '[]'::jsonb))
  from public.classes c where c.id = p_class and private.is_school_admin(c.school_id);
$$;

-- Students of the school who are not in this class, with the reason when they cannot enter.
create function public.class_candidates(p_class uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name,
           'waiting', exists (select 1 from public.class_waitlist w where w.class_id = c.id and w.student_id = s.id),
           'busy', private.student_clash(s.id, c.id, c.slot_id)) order by s.full_name, s.student_code), '[]'::jsonb)
  from public.classes c join public.students s on s.school_id = c.school_id and s.status = 'active'
  where c.id = p_class and private.is_school_admin(c.school_id)
    and not exists (select 1 from public.enrollments e where e.class_id = c.id and e.student_id = s.id and e.status = 'active');
$$;

-- Classes of the same subject, with a seat, where this student could move.
create function public.move_options(p_class uuid, p_student uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'level', l.name, 'slot', x.name, 'teacher', t.full_name) order by l.position, x.position), '[]'::jsonb)
  from public.classes here join public.levels hl on hl.id = here.level_id
  join public.classes c on c.school_id = here.school_id and c.id <> here.id and c.status in ('planned', 'active')
  join public.levels l on l.id = c.level_id and l.subject = hl.subject
  left join public.class_slots x on x.id = c.slot_id
  left join public.staff t on t.id = c.lead_staff_id
  where here.id = p_class and private.is_school_admin(here.school_id)
    and private.seats_taken(c.id) < coalesce(c.capacity, 0)
    and private.student_clash(p_student, c.id, c.slot_id, here.id) is null;
$$;

-- ---------- What the screen changes ----------
-- Creates (p_class empty) or edits. School, level, start date and code never change after creating.
create function public.save_class(p_class uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.classes; sc public.schools; x public.class_slots; t public.staff; v_room text; v_base text; v_start date; v_old uuid; v_who text; k jsonb;
begin
  if p_class is null then
    select * into sc from public.schools where id = (p_data ->> 'school_id')::uuid;
    if sc.id is null or not private.is_school_admin(sc.id) then raise exception 'NO_ACCESS'; end if;
    perform 1 from public.schools where id = sc.id for no key update;
  else
    c := private.open_class(p_class);
    select * into sc from public.schools where id = c.school_id;
  end if;
  select * into x from public.class_slots where id = private.txt(p_data, 'slot_id')::uuid and school_id = sc.id;
  select * into t from public.staff where id = private.txt(p_data, 'teacher_id')::uuid and school_id = sc.id and active and teaches;
  if x.id is null or t.id is null or (p_data ->> 'room') is null then raise exception 'CLASS_INCOMPLETE'; end if;
  if (p_data ->> 'room')::int not between 1 and sc.rooms then raise exception 'CLASS_INCOMPLETE'; end if;
  v_room := 'Salón ' || (p_data ->> 'room')::int;

  if exists (select 1 from public.classes o where o.school_id = sc.id and o.status in ('planned', 'active') and o.id is distinct from p_class
             and o.room = v_room and private.slots_overlap(o.slot_id, x.id)) then raise exception 'ROOM_TAKEN'; end if;
  if exists (select 1 from public.classes o join public.class_teachers ct on ct.class_id = o.id where o.status in ('planned', 'active')
             and o.id is distinct from p_class and ct.staff_id = t.id and private.slots_overlap(o.slot_id, x.id)) then raise exception 'TEACHER_BUSY'; end if;

  if p_class is null then
    v_start := private.txt(p_data, 'starts_on')::date;
    if v_start is null or not exists (select 1 from public.levels where id = private.txt(p_data, 'level_id')::uuid) then raise exception 'CLASS_INCOMPLETE'; end if;
    -- The same teacher can open the same level twice in a month: the second code ends in B, then C...
    select concat_ws('-', sc.code, extract(month from v_start)::int, to_char(v_start, 'YY'), l.code, substring(t.staff_code from 'E([0-9]+)$'))
      into v_base from public.levels l where l.id = (p_data ->> 'level_id')::uuid;
    insert into public.classes (school_id, level_id, class_code, starts_on, lead_staff_id, slot_id, schedule, start_time, end_time, room, capacity)
    select sc.id, (p_data ->> 'level_id')::uuid, v_base || s.letter, v_start, t.id, x.id, x.kind, x.start_time, x.end_time, v_room, sc.class_seats
    from (select '' as letter, 0 as n union all select chr(65 + g), g from generate_series(1, 25) g) s
    where not exists (select 1 from public.classes o where o.class_code = v_base || s.letter)
    order by s.n limit 1 returning * into c;
    if c.id is null then raise exception 'CLASS_INCOMPLETE'; end if;
  else
    select s.full_name, private.student_clash(s.id, c.id, x.id) into v_who, k
      from public.enrollments e join public.students s on s.id = e.student_id
      where e.class_id = c.id and e.status = 'active' and x.id is distinct from c.slot_id
        and private.student_clash(s.id, c.id, x.id) is not null order by s.full_name limit 1;
    if v_who is not null then raise exception 'STUDENT_BUSY|% ya está en %.', v_who, concat_ws(', ', k ->> 'level', k ->> 'slot'); end if;
    v_old := c.lead_staff_id;
    update public.classes set lead_staff_id = t.id, slot_id = x.id, schedule = x.kind, start_time = x.start_time, end_time = x.end_time,
      room = v_room, capacity = coalesce(capacity, sc.class_seats) where id = c.id returning * into c;
    if v_old is distinct from t.id then delete from public.class_teachers where class_id = c.id and staff_id = v_old; end if;
  end if;
  insert into public.class_teachers (class_id, staff_id, school_id) values (c.id, t.id, sc.id) on conflict do nothing;
  return jsonb_build_object('id', c.id, 'code', c.class_code);
end $$;

-- All of them or none.
create function public.add_students(p_class uuid, p_students uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.classes := private.open_class(p_class); s uuid;
begin
  if coalesce(cardinality(p_students), 0) = 0 then raise exception 'NO_STUDENTS'; end if;
  foreach s in array p_students loop perform private.give_seat(c, s); end loop;
end $$;

create function public.withdraw_student(p_class uuid, p_student uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.classes := private.open_class(p_class);
begin
  if nullif(btrim(p_reason), '') is null then raise exception 'REASON_REQUIRED'; end if;
  update public.enrollments set status = 'withdrawn', ended_on = private.today(), status_reason = btrim(left(p_reason, 200))
    where class_id = c.id and student_id = p_student and status = 'active';
  if not found then raise exception 'LIST_CHANGED'; end if;
end $$;

create function public.move_student(p_class uuid, p_student uuid, p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.classes := private.open_class(p_class); d public.classes := private.open_class(p_to);
begin
  if c.id = d.id or c.school_id <> d.school_id
     or (select subject from public.levels where id = c.level_id) <> (select subject from public.levels where id = d.level_id) then raise exception 'NO_ACCESS'; end if;
  if not exists (select 1 from public.enrollments where class_id = c.id and student_id = p_student and status = 'active') then raise exception 'LIST_CHANGED'; end if;
  perform private.give_seat(d, p_student, c.id);
  update public.enrollments set status = 'withdrawn', ended_on = private.today(), status_reason = 'Pasó a ' || d.class_code
    where class_id = c.id and student_id = p_student;
end $$;

create function public.add_to_waitlist(p_class uuid, p_students uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.classes := private.open_class(p_class); s uuid;
begin
  if coalesce(cardinality(p_students), 0) = 0 then raise exception 'NO_STUDENTS'; end if;
  if private.seats_taken(c.id) < coalesce(c.capacity, 0) then raise exception 'SEATS_LEFT'; end if;
  foreach s in array p_students loop
    if not exists (select 1 from public.students where id = s and school_id = c.school_id and status = 'active') then raise exception 'NO_ACCESS'; end if;
    if exists (select 1 from public.enrollments where class_id = c.id and student_id = s and status = 'active') then raise exception 'LIST_CHANGED'; end if;
    insert into public.class_waitlist (class_id, student_id, school_id) values (c.id, s, c.school_id) on conflict do nothing;
  end loop;
end $$;

create function public.remove_from_waitlist(p_class uuid, p_student uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.classes := private.open_class(p_class);
begin delete from public.class_waitlist where class_id = c.id and student_id = p_student; end $$;

-- The class ends: room, teacher and students are free. Its attendance stays in Reportes.
create function public.close_class(p_class uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c public.classes := private.open_class(p_class);
begin
  update public.enrollments set status = 'completed', ended_on = private.today() where class_id = c.id and status = 'active';
  delete from public.class_waitlist where class_id = c.id;
  update public.classes set status = 'completed', closed_on = private.today() where id = c.id;
end $$;

-- Same as 0004, plus the closed classes, so their reports can still be read.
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
    'staff', (select jsonb_build_object('name', t.full_name, 'code', t.staff_code)
              from public.staff t where t.profile_id = auth.uid() and t.active order by t.staff_code limit 1),
    'today', private.today(),
    'admin_all', private.is_org_admin(),
    'admin_schools', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name) order by s.name)
                               from public.schools s where s.active and private.is_school_admin(s.id)), '[]'::jsonb),
    'classes', coalesce((select jsonb_agg(j order by start_time nulls last, class_code) from mine where status = 'active'), '[]'::jsonb),
    'closed', coalesce((select jsonb_agg(j order by class_code) from mine where status = 'completed'), '[]'::jsonb));
$$;

-- ---------- Who may call what ----------
revoke execute on function private.today(), private.slots_overlap(uuid, uuid), private.student_clash(uuid, uuid, uuid, uuid), private.seats_taken(uuid),
  private.open_class(uuid), private.give_seat(public.classes, uuid, uuid) from public;
grant execute on function private.today(), private.student_clash(uuid, uuid, uuid, uuid), private.seats_taken(uuid) to authenticated;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in
    ('class_board','class_list','class_candidates','move_options','save_class','add_students','withdraw_student','move_student',
     'add_to_waitlist','remove_from_waitlist','close_class') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;
