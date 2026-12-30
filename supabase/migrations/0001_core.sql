-- DAEF School App: core schema (phase 1)
-- Schools, access, students, classes, enrollment, attendance, curriculum progress, grades.
-- Run as a Supabase migration on an EMPTY project. Contains no student data and no secrets.
--
-- Rules this file enforces:
--   * Every school-owned row carries school_id, and composite foreign keys stop
--     a row in one school from pointing at a row in another.
--   * RLS is on for every table. Signed-out visitors get nothing.
--   * Teachers see only the classes they are assigned to, and never see private student data.

begin;

create schema if not exists private;
revoke all on schema private from public;

-- ---------- Types ----------
create type public.school_role       as enum ('school_admin', 'teacher');
create type public.student_status    as enum ('active', 'inactive', 'graduated');
create type public.class_status      as enum ('planned', 'active', 'completed', 'cancelled');
create type public.enrollment_status as enum ('active', 'withdrawn', 'completed');
create type public.session_status    as enum ('held', 'cancelled');
create type public.attendance_status as enum ('present', 'late', 'absent_excused', 'absent_unexcused');

-- ---------- Schools and access ----------
create table public.schools (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique check (code ~ '^[A-Z]{3}$'),
  name       text not null,
  active     boolean not null default false,   -- reserved codes stay false until the school opens
  timezone   text not null default 'America/Santo_Domingo',
  created_at timestamptz not null default now()
);

create table public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  email      text,
  full_name  text,
  created_at timestamptz not null default now()
);

-- DAEF-wide admins: can see and manage every school.
create table public.org_admins (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.memberships (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  school_id  uuid not null references public.schools (id) on delete cascade,
  role       public.school_role not null,
  active     boolean not null default true,
  created_at timestamptz not null default now(),
  primary key (profile_id, school_id)
);
create index on public.memberships (school_id);

-- ---------- Curriculum (shared by all schools) ----------
create table public.levels (
  id       uuid primary key default gen_random_uuid(),
  code     text not null unique,          -- SPR, RTS, STM, BUD, EXB, MPC
  name     text not null,
  subject  text not null,
  cefr     text,
  position int  not null default 0
);

create table public.lessons (
  id         uuid primary key default gen_random_uuid(),
  level_id   uuid not null references public.levels (id),
  module_num int  not null check (module_num > 0),
  lesson_num int  not null check (lesson_num > 0),
  title      text not null,
  unique (level_id, lesson_num),
  unique (id, level_id)
);

create table public.lesson_phases (
  phase_num int primary key,
  name      text not null
);

-- ---------- Students ----------
create table public.students (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools (id),
  student_code text not null,             -- CUEL, e.g. POP-001, assigned automatically
  full_name    text not null,
  photo_path   text,                      -- file in private storage, named by CUEL
  status       public.student_status not null default 'active',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (school_id, student_code),
  unique (id, school_id)
);

-- Admin-only details, kept apart so a teacher query can never return them.
create table public.student_private (
  student_id   uuid primary key,
  school_id    uuid not null,
  birth_date   date,
  gender       text,
  phone        text,
  email        text,
  neighborhood text,
  education    text,
  religion     text,
  congregation text,
  updated_at   timestamptz not null default now(),
  foreign key (student_id, school_id) references public.students (id, school_id) on delete cascade
);
create index on public.student_private (school_id);

-- Parents and guardians: one record per person per school, linked to any number of students.
-- profile_id stays empty for now; it is where a future parent login would attach.
create table public.guardians (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools (id),
  profile_id  uuid references public.profiles (id) on delete set null,
  guardian_code text not null,            -- POP-P001, assigned automatically
  full_name   text not null,
  phone       text,
  email       text,
  national_id text,                       -- cedula; optional, helps spot the same parent entered twice
  address     text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (guardian_code),
  unique (school_id, national_id),
  unique (school_id, profile_id),
  unique (id, school_id)
);
create index on public.guardians (profile_id);

create table public.student_guardians (
  student_id           uuid not null,
  guardian_id          uuid not null,
  school_id            uuid not null,
  relationship         text,              -- mother, father, grandparent, legal guardian...
  is_primary           boolean not null default false,
  is_emergency_contact boolean not null default false,
  can_pick_up          boolean not null default false,
  primary key (student_id, guardian_id),
  foreign key (student_id, school_id)  references public.students (id, school_id)  on delete cascade,
  foreign key (guardian_id, school_id) references public.guardians (id, school_id) on delete cascade
);
create index on public.student_guardians (guardian_id);
create index on public.student_guardians (school_id);
create unique index one_primary_guardian on public.student_guardians (student_id) where is_primary;

-- ---------- Staff and classes ----------
-- Everyone who works at a school: teachers, administrator, assistant, coordinator.
-- profile_id stays empty until the person has a login, so history can be imported first.
create table public.staff (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools (id),
  profile_id   uuid references public.profiles (id) on delete set null,
  staff_code   text not null,             -- POP-E01, assigned automatically
  full_name    text not null,
  job_title    text,
  photo_path   text,                      -- file in private storage, named by code
  active       boolean not null default true,
  unique (school_id, staff_code),
  unique (school_id, profile_id),
  unique (id, school_id)
);
create index on public.staff (profile_id);

create table public.classes (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools (id),
  level_id     uuid not null references public.levels (id),
  class_code   text not null unique,      -- IDTrans, e.g. POP-1-27-SPR-01, built automatically
  starts_on    date,                      -- first month of the class
  lead_staff_id uuid,                     -- teacher who opened the class; the code keeps this number
  schedule     text,                      -- Diaria, Sabatina, Viernes
  start_time   time,
  room         text,
  capacity     int check (capacity > 0),
  status       public.class_status not null default 'active',
  created_at   timestamptz not null default now(),
  unique (id, school_id),
  unique (id, level_id),
  foreign key (lead_staff_id, school_id) references public.staff (id, school_id)
);

create table public.class_teachers (
  class_id   uuid not null,
  staff_id uuid not null,
  school_id  uuid not null,
  primary key (class_id, staff_id),
  foreign key (class_id, school_id)   references public.classes (id, school_id)  on delete cascade,
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete cascade
);
create index on public.class_teachers (staff_id);

-- One row per student per class. Withdrawing changes the status; the history stays.
create table public.enrollments (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null,
  class_id      uuid not null,
  student_id    uuid not null,
  status        public.enrollment_status not null default 'active',
  enrolled_on   date,
  ended_on      date,
  status_reason text,
  unique (class_id, student_id),
  foreign key (class_id, school_id)   references public.classes (id, school_id),
  foreign key (student_id, school_id) references public.students (id, school_id)
);
create index on public.enrollments (student_id);
create index on public.enrollments (school_id);

-- ---------- Sessions and attendance ----------
create table public.class_sessions (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null,
  class_id      uuid not null,
  session_date  date not null,
  lesson_id     uuid references public.lessons (id),
  status        public.session_status not null default 'held',
  cancel_reason text,
  notes         text,
  recorded_by   uuid references public.profiles (id),
  created_at    timestamptz not null default now(),
  unique (class_id, session_date),        -- confirmed: a class never meets twice in one day
  unique (id, class_id),
  foreign key (class_id, school_id) references public.classes (id, school_id)
);
create index on public.class_sessions (school_id, session_date);

-- The primary key is what stops a second save from creating a duplicate.
create table public.attendance (
  session_id  uuid not null,
  student_id  uuid not null,
  class_id    uuid not null,
  status      public.attendance_status not null,
  notes       text,
  recorded_by uuid references public.profiles (id),
  updated_at  timestamptz not null default now(),
  primary key (session_id, student_id),
  foreign key (session_id, class_id) references public.class_sessions (id, class_id) on delete cascade,
  foreign key (class_id, student_id) references public.enrollments (class_id, student_id)
);
create index on public.attendance (class_id, student_id);

-- ---------- Curriculum progress ----------
create table public.class_progress (
  class_id     uuid not null,
  level_id     uuid not null,
  lesson_id    uuid not null,
  phase_num    int  not null references public.lesson_phases (phase_num),
  completed_on date not null default current_date,
  recorded_by  uuid references public.profiles (id),
  updated_at   timestamptz not null default now(),
  primary key (class_id, lesson_id, phase_num),
  foreign key (class_id, level_id)  references public.classes (id, level_id) on delete cascade,
  foreign key (lesson_id, level_id) references public.lessons (id, level_id)
);

-- ---------- Grades (new: SIGA has no equivalent) ----------
create table public.assessments (
  id          uuid primary key default gen_random_uuid(),
  class_id    uuid not null references public.classes (id),
  title       text not null,
  category    text,                       -- quiz, exam, project, participation...
  held_on     date,
  max_score   numeric(6,2) not null default 100 check (max_score > 0),
  weight      numeric(6,2) not null default 1 check (weight >= 0),
  recorded_by uuid references public.profiles (id),
  updated_at  timestamptz not null default now(),
  unique (id, class_id)
);
create index on public.assessments (class_id);

create table public.grades (
  assessment_id uuid not null,
  student_id    uuid not null,
  class_id      uuid not null,
  score         numeric(6,2) check (score >= 0),   -- empty = not graded yet
  comment       text,
  recorded_by   uuid references public.profiles (id),
  updated_at    timestamptz not null default now(),
  primary key (assessment_id, student_id),
  foreign key (assessment_id, class_id) references public.assessments (id, class_id) on delete cascade,
  foreign key (class_id, student_id)    references public.enrollments (class_id, student_id)
);
create index on public.grades (class_id, student_id);

-- ---------- Audit trail ----------
create table public.audit_log (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  actor      uuid,
  school_id  uuid,
  table_name text not null,
  action     text not null,
  old_row    jsonb,
  new_row    jsonb
);
create index on public.audit_log (school_id, at desc);

-- ---------- Access helpers (run with owner rights so policies do not recurse) ----------
create function private.is_org_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.org_admins where profile_id = auth.uid());
$$;

create function private.is_school_admin(p_school uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_org_admin() or exists (
    select 1 from public.memberships m
    where m.profile_id = auth.uid() and m.school_id = p_school
      and m.role = 'school_admin' and m.active);
$$;

create function private.is_member(p_school uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_org_admin() or exists (
    select 1 from public.memberships m
    where m.profile_id = auth.uid() and m.school_id = p_school and m.active);
$$;

create function private.is_any_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_org_admin() or exists (
    select 1 from public.memberships m where m.profile_id = auth.uid() and m.active);
$$;

create function private.teaches_class(p_class uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.class_teachers ct
    join public.staff t    on t.id = ct.staff_id and t.active
    join public.memberships m on m.profile_id = t.profile_id and m.school_id = t.school_id and m.active
    where ct.class_id = p_class and t.profile_id = auth.uid());
$$;

create function private.can_use_class(p_class uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.teaches_class(p_class) or exists (
    select 1 from public.classes c
    where c.id = p_class and private.is_school_admin(c.school_id));
$$;

create function private.is_class_admin(p_class uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.classes c
    where c.id = p_class and private.is_school_admin(c.school_id));
$$;

create function private.teaches_student(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.enrollments e
    where e.student_id = p_student and private.teaches_class(e.class_id));
$$;

grant usage on schema private to authenticated, service_role;
revoke execute on all functions in schema private from public;
grant execute on all functions in schema private to authenticated, service_role;

-- ---------- Triggers ----------
create function private.stamp() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.recorded_by := coalesce(auth.uid(), new.recorded_by);   -- a user cannot sign as someone else
  return new;
end $$;

create function private.touch() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create function private.check_score() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.score > (select max_score from public.assessments where id = new.assessment_id) then
    raise exception 'Score is higher than the maximum for this assessment' using errcode = '23514';
  end if;
  return new;
end $$;

-- ---------- Automatic codes ----------
-- Each school counts on its own. A number is never given out twice, even after someone leaves.
create table private.code_counters (
  school_id uuid not null references public.schools (id),
  kind      text not null,
  last_num  int  not null,
  primary key (school_id, kind)
);
alter table private.code_counters enable row level security;

-- Arguments: column name, letter after the dash ('' for students), minimum digits.
create function private.assign_code() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  col text := tg_argv[0]; letter text := tg_argv[1]; pad int := tg_argv[2]::int;
  given text := to_jsonb(new) ->> col; sc public.schools; num int;
begin
  select * into sc from public.schools where id = new.school_id;
  if not sc.active then raise exception 'School % is not open yet', sc.code using errcode = '23514'; end if;
  if given is null then
    insert into private.code_counters as c values (new.school_id, col, 1)
      on conflict (school_id, kind) do update set last_num = c.last_num + 1 returning last_num into num;
    given := sc.code || '-' || letter || lpad(num::text, greatest(pad, length(num::text)), '0');
    return jsonb_populate_record(new, jsonb_build_object(col, given));
  end if;
  if given !~ ('^' || sc.code || '-' || letter || '[0-9]{' || pad || ',}$') then
    raise exception 'Code % does not match this school''s format', given using errcode = '23514';
  end if;
  num := substring(given from '[0-9]+$')::int;
  insert into private.code_counters as c values (new.school_id, col, num)
    on conflict (school_id, kind) do update set last_num = greatest(c.last_num, excluded.last_num);
  return new;
end $$;

-- School, start month, start year, level, teacher number: POP-1-27-SPR-01.
-- A letter may follow (POP-1-27-SPR-01B) if a teacher ever opens two in the same month.
create function private.assign_class_code() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sc public.schools; lvl text; num text;
begin
  select * into sc from public.schools where id = new.school_id;
  if not sc.active then raise exception 'School % is not open yet', sc.code using errcode = '23514'; end if;
  select code into lvl from public.levels where id = new.level_id;
  if new.class_code is null then
    select substring(staff_code from 'E([0-9]+)$') into num from public.staff where id = new.lead_staff_id;
    if new.starts_on is null or num is null then
      raise exception 'A new class needs a start date and a teacher' using errcode = '23514';
    end if;
    new.class_code := concat_ws('-', sc.code, extract(month from new.starts_on)::int, to_char(new.starts_on, 'YY'), lvl, num);
  elsif new.class_code !~ ('^' || sc.code || '-([1-9]|1[0-2])-[0-9]{2}-' || lvl || '-[0-9]{2,}[A-Z]?$') then
    raise exception 'Class code % does not match its school and level', new.class_code using errcode = '23514';
  end if;
  return new;
end $$;

create function private.keep_code() returns trigger
language plpgsql set search_path = '' as $$
begin
  if to_jsonb(new) ->> tg_argv[0] is distinct from to_jsonb(old) ->> tg_argv[0] or new.school_id <> old.school_id then
    raise exception 'Codes are permanent and cannot be changed' using errcode = '23514';
  end if;
  return new;
end $$;

create trigger assign_code before insert on public.students  for each row execute function private.assign_code('student_code', '', '3');
create trigger assign_code before insert on public.staff     for each row execute function private.assign_code('staff_code', 'E', '2');
create trigger assign_code before insert on public.guardians for each row execute function private.assign_code('guardian_code', 'P', '3');
create trigger assign_code before insert on public.classes   for each row execute function private.assign_class_code();
create trigger keep_code before update on public.students  for each row execute function private.keep_code('student_code');
create trigger keep_code before update on public.staff     for each row execute function private.keep_code('staff_code');
create trigger keep_code before update on public.guardians for each row execute function private.keep_code('guardian_code');
create trigger keep_code before update on public.classes   for each row execute function private.keep_code('class_code');

create function private.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  s uuid  := (r ->> 'school_id')::uuid;
begin
  if s is null and r ? 'class_id' then
    select school_id into s from public.classes where id = (r ->> 'class_id')::uuid;
  end if;
  insert into public.audit_log (actor, school_id, table_name, action, old_row, new_row)
  values (auth.uid(), s, tg_table_name, tg_op, o, n);
  return null;
end $$;

create function private.new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, email) values (new.id, new.email) on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.new_user();

do $$
declare t text;
begin
  foreach t in array array['class_sessions','attendance','class_progress','assessments','grades'] loop
    execute format('create trigger stamp before insert or update on public.%I for each row execute function private.stamp()', t);
  end loop;
  foreach t in array array['students','student_private','guardians','attendance','class_progress','assessments','grades'] loop
    execute format('create trigger touch before update on public.%I for each row execute function private.touch()', t);
  end loop;
  foreach t in array array['org_admins','memberships','students','student_private','guardians','student_guardians','class_teachers',
                           'enrollments','class_sessions','attendance','assessments','grades'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;
create trigger check_score before insert or update on public.grades
  for each row execute function private.check_score();

revoke execute on all functions in schema private from public;

-- ---------- Row-level security ----------
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
revoke insert, update, delete on public.audit_log, public.profiles from authenticated;
grant update (full_name) on public.profiles to authenticated;

create policy read   on public.schools for select to authenticated using (private.is_member(id));
create policy manage on public.schools for all    to authenticated using (private.is_org_admin()) with check (private.is_org_admin());

create policy read on public.profiles for select to authenticated using (
  id = auth.uid() or private.is_org_admin()
  or exists (select 1 from public.memberships m where m.profile_id = profiles.id and private.is_school_admin(m.school_id)));
create policy edit_self on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy manage on public.org_admins for all to authenticated using (private.is_org_admin()) with check (private.is_org_admin());

create policy read   on public.memberships for select to authenticated using (profile_id = auth.uid() or private.is_school_admin(school_id));
create policy manage on public.memberships for all    to authenticated using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));

-- Shared curriculum: any member reads, DAEF admins edit.
create policy read   on public.levels        for select to authenticated using (private.is_any_member());
create policy manage on public.levels        for all    to authenticated using (private.is_org_admin()) with check (private.is_org_admin());
create policy read   on public.lessons       for select to authenticated using (private.is_any_member());
create policy manage on public.lessons       for all    to authenticated using (private.is_org_admin()) with check (private.is_org_admin());
create policy read   on public.lesson_phases for select to authenticated using (private.is_any_member());
create policy manage on public.lesson_phases for all    to authenticated using (private.is_org_admin()) with check (private.is_org_admin());

create policy read   on public.students for select to authenticated using (private.is_school_admin(school_id) or private.teaches_student(id));
create policy manage on public.students for all    to authenticated using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));
create policy manage on public.student_private for all to authenticated using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));
create policy manage on public.guardians       for all to authenticated using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));
create policy manage on public.student_guardians for all to authenticated using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));

create policy read   on public.staff for select to authenticated using (private.is_member(school_id));
create policy manage on public.staff for all    to authenticated using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));

create policy read   on public.classes for select to authenticated using (private.is_school_admin(school_id) or private.teaches_class(id));
create policy manage on public.classes for all    to authenticated using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));
create policy read   on public.class_teachers for select to authenticated using (private.can_use_class(class_id));
create policy manage on public.class_teachers for all    to authenticated using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));
create policy read   on public.enrollments for select to authenticated using (private.can_use_class(class_id));
create policy manage on public.enrollments for all    to authenticated using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));

-- Class work: the assigned teacher adds and corrects; only admins delete.
do $$
declare t text;
begin
  foreach t in array array['class_sessions','attendance','class_progress','assessments','grades'] loop
    execute format('create policy read on public.%I for select to authenticated using (private.can_use_class(class_id))', t);
    execute format('create policy add  on public.%I for insert to authenticated with check (private.can_use_class(class_id))', t);
    execute format('create policy edit on public.%I for update to authenticated using (private.can_use_class(class_id)) with check (private.can_use_class(class_id))', t);
  end loop;
  foreach t in array array['class_sessions','attendance','assessments','grades'] loop
    execute format('create policy remove on public.%I for delete to authenticated using (private.is_class_admin(class_id))', t);
  end loop;
end $$;
-- Un-ticking a lesson phase is normal work, so teachers may delete those.
create policy remove on public.class_progress for delete to authenticated using (private.can_use_class(class_id));

create policy read on public.audit_log for select to authenticated
  using (private.is_org_admin() or (school_id is not null and private.is_school_admin(school_id)));

-- ---------- Reference data ----------
insert into public.schools (code, name, active) values
  ('POP', 'Puerto Plata', true), ('LVG', 'La Vega', true),
  ('STI', 'Santiago', false), ('SDQ', 'Santo Domingo', false);

insert into public.levels (code, name, subject, cefr, position) values
  ('SPR', 'SPROUT!', 'English', 'A1', 1),
  ('RTS', 'ROOTS!',  'English', 'A2', 2),
  ('STM', 'STEM!',   'English', 'B1', 3),
  ('BUD', 'BUD!',    'English', 'B2', 4),
  ('EXB', 'Excel Básico', 'Tecnología', null, 5),
  ('MPC', 'Manejo de Presentación y Canva', 'Tecnología', null, 6);

insert into public.lesson_phases (phase_num, name) values
  (1, 'Key Vocabulary'), (2, 'Warm-Up'), (3, 'Grammar Focus'), (4, 'Guided Practice'),
  (5, 'All-4 Integrated Skills'), (6, 'Assessments'), (7, 'Projects');

commit;
