-- The student's file: notes, conduct, and a formal way out. Run once, after 0013_closing_receiver.sql.
--
-- What this file enforces:
--   * The whole file is only for the administration. A teacher sees the basics of the students they teach today: photo, class,
--     attendance in their own class, notes meant for them and who to call in an emergency. Never payments, cedula, religion or conduct.
--   * Cedula, schooling and religion are not sent with the file. They are asked for apart, and each time it is written down who looked.
--   * The serious measures need the student's own version first. Facts already saved are not rewritten.
--   * Leaving the school is one single record, from the file or from the payments screen: reason, date, what was owed and who said so.
--   * Someone who left with a condition does not come back until the administration lifts it, with the reason in writing.
--   * Late payments: one month is tolerated. With two whole months unpaid, the third starts with a notice. With three, the administration
--     may pause the classes. It is never automatic, because some families are going through real hardship. Paying everything ends the pause by itself.
--   * The reason for leaving is kept where only the administration reads it. In the class lists it only says that they left.
begin;

-- ---------- Notes ----------
create table public.student_notes (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null,
  student_id       uuid not null,
  kind             text not null check (kind in ('Desempeño', 'Conducta', 'Familia', 'Reunión', 'Otra')),
  body             text not null check (btrim(body) <> ''),
  teachers_see     boolean not null default false,
  author_id        uuid references public.profiles (id) on delete set null,
  author_name      text not null,
  created_at       timestamptz not null default now(),
  removed_at       timestamptz,
  removed_name     text,
  foreign key (student_id, school_id) references public.students (id, school_id)
);
create index on public.student_notes (student_id, created_at desc);
create index on public.student_notes (school_id);

-- ---------- Conduct: the rules of the student code of ethics, GH-CDE-LA-001, version 1.0 ----------
create table public.conduct_rules (
  level  text not null check (level in ('leve', 'grave', 'gravisima')),
  letter text not null check (letter ~ '^[a-z]$'),
  name   text not null,
  active boolean not null default true,
  primary key (level, letter)
);
insert into public.conduct_rules (level, letter, name) values
  ('leve', 'a', 'Interrumpir la clase'), ('leve', 'b', 'Usar el celular sin permiso'), ('leve', 'c', 'Llegar tarde sin justificación'),
  ('leve', 'd', 'Vestimenta o higiene'), ('leve', 'e', 'Comer donde no se permite'), ('leve', 'f', 'Descuidar los materiales'),
  ('leve', 'g', 'Dormir o mostrar desinterés'), ('leve', 'h', 'Tono irrespetuoso leve'), ('leve', 'i', 'Salir del aula sin permiso'),
  ('leve', 'j', 'Empujones o bromas pesadas'),
  ('grave', 'a', 'Insultar o humillar'), ('grave', 'b', 'Bullying o intimidación'), ('grave', 'c', 'Difundir rumores o información privada'),
  ('grave', 'd', 'Copiar o cometer fraude académico'), ('grave', 'e', 'Falsificar o dar información falsa'), ('grave', 'f', 'Dañar los bienes a propósito'),
  ('grave', 'g', 'Desobedecer de forma desafiante'), ('grave', 'h', 'Grabar o publicar sin permiso'), ('grave', 'i', 'Ofender por redes o WhatsApp'),
  ('grave', 'j', 'Discusiones o conflictos físicos menores'), ('grave', 'k', 'Repetir faltas leves'), ('grave', 'l', 'Irse de la academia sin permiso'),
  ('gravisima', 'a', 'Agresión física'), ('gravisima', 'b', 'Bullying severo o ciberacoso'), ('gravisima', 'c', 'Discriminación'),
  ('gravisima', 'd', 'Amenazas'), ('gravisima', 'e', 'Alcohol, vapeadores o drogas'), ('gravisima', 'f', 'Armas u objetos peligrosos'),
  ('gravisima', 'g', 'Robo o extorsión'), ('gravisima', 'h', 'Difundir contenido íntimo'), ('gravisima', 'i', 'Acoso sexual'),
  -- Letter j is about relations between staff and minors: that is never the student's fault, so it is not here.
  ('gravisima', 'k', 'Entrar a cuentas o sistemas ajenos'), ('gravisima', 'l', 'Alterar calificaciones'),
  ('gravisima', 'm', 'Denunciar en falso a propósito'), ('gravisima', 'n', 'Otra conducta de igual gravedad');

-- needs_version: cannot be applied before hearing the student (article 8, letter d).
create table public.conduct_measures (
  level         text not null check (level in ('leve', 'grave', 'gravisima')),
  name          text not null,
  needs_version boolean not null,
  position      int not null,
  primary key (level, name)
);
insert into public.conduct_measures (level, name, needs_version, position) values
  ('leve', 'Llamado de atención verbal', false, 1), ('leve', 'Conversación formativa', false, 2), ('leve', 'Aviso a la familia', false, 3), ('leve', 'Reflexión escrita', false, 4),
  ('grave', 'Decisión pendiente', false, 1), ('grave', 'Citación a la familia', false, 2), ('grave', 'Amonestación escrita', true, 3), ('grave', 'Carta compromiso firmada', true, 4),
  ('grave', 'Orientación o mediación', true, 5), ('grave', 'Reparar el daño', true, 6), ('grave', 'Suspensión temporal', true, 7), ('grave', 'Matrícula condicionada', true, 8),
  ('gravisima', 'Decisión pendiente', false, 1), ('gravisima', 'Suspensión preventiva', false, 2), ('gravisima', 'Matrícula estrictamente condicionada', true, 3), ('gravisima', 'Salida definitiva', true, 4);

create table public.conduct_records (
  id              uuid primary key,                      -- the screen makes it, so pressing twice never saves twice
  school_id       uuid not null,
  student_id      uuid not null,
  level           text not null,
  letter          text not null,
  happened_on     date not null,
  reported_by     text,
  facts           text not null check (btrim(facts) <> ''),
  student_version text,
  measure         text not null,
  family_told_on  date,
  evidence_path   text unique,
  author_id       uuid references public.profiles (id) on delete set null,
  author_name     text not null,
  created_at      timestamptz not null default now(),
  voided_at       timestamptz,
  voided_name     text,
  void_reason     text,
  check ((voided_at is null) = (void_reason is null)),
  unique (id, student_id),
  foreign key (level, letter) references public.conduct_rules (level, letter),
  foreign key (level, measure) references public.conduct_measures (level, name),
  foreign key (student_id, school_id) references public.students (id, school_id)
);
create index on public.conduct_records (student_id, happened_on desc);
create index on public.conduct_records (school_id);

-- ---------- Leaving the school ----------
create table public.student_exits (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null,
  student_id   uuid not null,
  stay_id      uuid not null unique,
  exit_code    text not null unique,                      -- POP-S0001
  kind         text not null check (kind in ('familia', 'disciplina')),
  left_on      date not null,
  last_month   date not null,
  reason       text not null,
  told_by      text,
  notes        text,
  conduct_id   uuid,
  may_return   text not null check (may_return in ('si', 'autorizacion', 'no')),
  owed         numeric(10,2) not null,                    -- inside information: it never goes on the certificate
  entered_on   date,
  classes      text[] not null default '{}',
  author_id    uuid references public.profiles (id) on delete set null,
  author_name  text not null,
  created_at   timestamptz not null default now(),
  check ((kind = 'disciplina') = (conduct_id is not null)),
  foreign key (student_id, school_id) references public.students (id, school_id),
  foreign key (stay_id, student_id) references public.student_stays (id, student_id),
  foreign key (conduct_id, student_id) references public.conduct_records (id, student_id)
);
create index on public.student_exits (student_id, created_at desc);
create index on public.student_exits (school_id, left_on);

-- ---------- A pause from classes: for late payments or for conduct ----------
-- The student keeps their seat and their class. The teacher only sees that there is a pause, never why.
create table public.student_pauses (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null,
  student_id   uuid not null,
  kind         text not null check (kind in ('pago', 'conducta')),
  starts_on    date not null,
  until        date,                                      -- last day of the pause; empty = until it is lifted
  notes        text not null check (btrim(notes) <> ''),
  author_id    uuid references public.profiles (id) on delete set null,
  author_name  text not null,
  created_at   timestamptz not null default now(),
  lifted_at    timestamptz,
  lifted_name  text,
  lifted_why   text,
  check (until >= starts_on),
  foreign key (student_id, school_id) references public.students (id, school_id)
);
create index on public.student_pauses (student_id);
create index on public.student_pauses (school_id);
create unique index one_open_pause on public.student_pauses (student_id, kind) where lifted_at is null;

-- ---------- Access ----------
do $$
declare t text;
begin
  foreach t in array array['student_notes', 'conduct_records', 'student_exits', 'student_pauses'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy read on public.%I for select to authenticated using (private.is_school_admin(school_id))', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
  foreach t in array array['conduct_rules', 'conduct_measures'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy read on public.%I for select to authenticated using (private.is_any_member())', t);
  end loop;
end $$;

-- Teaches this student today, in an open class. Someone who no longer does stops seeing the file.
create function private.teaches_now(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.enrollments e join public.classes c on c.id = e.class_id
    where e.student_id = p_student and e.status = 'active' and c.status = 'active' and private.teaches_class(c.id)) $$;

-- ---------- Evidence, in its own private storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('conduct', 'conduct', false, 4194304, array['image/jpeg', 'application/pdf']);

create function private.can_manage_evidence(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_name is null or p_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/conduct/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|pdf)$' then return false; end if;
  return private.is_school_admin(split_part(p_name, '/', 1)::uuid)
    and exists (select 1 from public.students where id = split_part(p_name, '/', 3)::uuid and school_id = split_part(p_name, '/', 1)::uuid);
end $$;
create function private.evidence_in_use(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.conduct_records where evidence_path = p_name) $$;

create policy conduct_read   on storage.objects for select to authenticated using (bucket_id = 'conduct' and private.can_manage_evidence(name));
create policy conduct_add    on storage.objects for insert to authenticated with check (bucket_id = 'conduct' and private.can_manage_evidence(name));
create policy conduct_remove on storage.objects for delete to authenticated using (bucket_id = 'conduct' and private.can_manage_evidence(name) and not private.evidence_in_use(name));

-- ---------- Pieces the file is made of ----------
-- p_mine: only the classes this person teaches.
create function private.attendance_totals(p_student uuid, p_mine boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('total', count(*), 'present', count(*) filter (where a.status = 'present'), 'late', count(*) filter (where a.status = 'late'),
    'excused', count(*) filter (where a.status = 'absent_excused'), 'unexcused', count(*) filter (where a.status = 'absent_unexcused'))
  from public.attendance a join public.class_sessions s on s.id = a.session_id and s.status = 'held'
  where a.student_id = p_student and (not p_mine or private.teaches_class(a.class_id)) $$;

create function private.student_classes(p_student uuid, p_mine boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'code', c.class_code, 'level', l.name, 'subject', l.subject, 'room', c.room, 'teacher', t.full_name, 'teacher_photo', t.photo_path,
      'slot', x.name, 'days', to_jsonb(x.days), 'time', to_char(c.start_time, 'HH24:MI'), 'end_time', to_char(c.end_time, 'HH24:MI'), 'since', e.enrolled_on) order by l.position), '[]'::jsonb)
  from public.enrollments e join public.classes c on c.id = e.class_id and c.status in ('planned', 'active') join public.levels l on l.id = c.level_id
  left join public.class_slots x on x.id = c.slot_id left join public.staff t on t.id = c.lead_staff_id
  where e.student_id = p_student and e.status = 'active' and (not p_mine or private.teaches_class(c.id)) $$;

create function private.student_people(p_student uuid, p_emergency boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'name', g.full_name, 'relationship', x.relationship, 'phone', g.phone, 'primary', x.is_primary) order by x.is_primary desc, g.full_name), '[]'::jsonb)
  from public.student_guardians x join public.guardians g on g.id = x.guardian_id
  where x.student_id = p_student and (not p_emergency or x.is_emergency_contact or x.is_primary) $$;

create function private.student_age(p_birth date) returns int
language sql stable set search_path = '' as $$ select extract(year from age(private.today(), p_birth))::int $$;

create function private.exit_json(k public.student_exits) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', k.id, 'code', k.exit_code, 'kind', k.kind, 'left_on', k.left_on, 'last_month', k.last_month, 'reason', k.reason, 'told_by', k.told_by, 'notes', k.notes,
    'may_return', k.may_return, 'owed', k.owed, 'entered_on', k.entered_on, 'classes', to_jsonb(k.classes), 'by', k.author_name, 'at', k.created_at,
    'student', s.full_name, 'student_code', s.student_code, 'school', c.name, 'minor', coalesce(private.is_minor(p.birth_date), false),
    'guardian', private.student_people(s.id, false) -> 0)
  from public.students s join public.schools c on c.id = s.school_id left join public.student_private p on p.student_id = s.id where s.id = k.student_id $$;

-- Whole months already over and still unpaid, from the time they are in now.
create function private.months_behind(p_student uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from private.charges(p_student) c where not c.old and c.month < private.this_month() $$;

-- bien: at most one month behind | aviso: two, time to call the family | pausa: three or more, the administration may pause the classes
create function private.pay_alert(p_behind int) returns text
language sql immutable set search_path = '' as $$ select case when p_behind >= 3 then 'pausa' when p_behind = 2 then 'aviso' else 'bien' end $$;

create function private.open_pauses(p_student uuid) returns setof public.student_pauses
language sql stable security definer set search_path = '' as $$
  select * from public.student_pauses where student_id = p_student and lifted_at is null and starts_on <= private.today() and (until is null or until >= private.today()) $$;

-- Only yes or no, and only to whoever works with that student.
create function private.is_paused(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.open_pauses(p_student))
    and (private.teaches_now(p_student) or exists (select 1 from public.students s where s.id = p_student and private.is_school_admin(s.school_id))) $$;

-- ---------- What the screens read ----------
create function public.student_directory() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path, 'school', c.name, 'active', s.status = 'active',
    'paused', private.is_paused(s.id), 'pay_alert', private.pay_alert(private.months_behind(s.id)),
    'classes', coalesce((select jsonb_agg(l.name order by l.position) from public.enrollments e join public.classes q on q.id = e.class_id join public.levels l on l.id = q.level_id
                where e.student_id = s.id and e.status = 'active'), '[]'::jsonb)) order by s.status <> 'active', s.full_name, s.student_code), '[]'::jsonb)
  from public.students s join public.schools c on c.id = s.school_id where private.is_school_admin(s.school_id) $$;

create function public.student_file(p_student uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'school_id', s.school_id, 'school', c.name, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path, 'active', s.status = 'active',
    'no_images', s.images_ok is false, 'images_asked', s.images_ok is not null, 'today', private.today(),
    'birth_date', p.birth_date, 'age', private.student_age(p.birth_date), 'minor', coalesce(private.is_minor(p.birth_date), false), 'gender', p.gender, 'phone', p.phone, 'email', p.email,
    'address', p.neighborhood, 'emergency_contact', p.emergency_contact,
    'people', private.student_people(s.id, false),
    'classes', private.student_classes(s.id, false),
    'attendance', private.attendance_totals(s.id, false),
    'money', (select jsonb_build_object('due', coalesce(sum(h.amount + h.late_fee) filter (where h.due and not h.old), 0), 'old', coalesce(sum(h.amount + h.late_fee) filter (where h.old), 0),
                'overdue', coalesce(bool_or(h.overdue and not h.old), false), 'months_behind', private.months_behind(s.id), 'alert', private.pay_alert(private.months_behind(s.id))) from private.charges(s.id) h),
    'pauses', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'kind', z.kind, 'starts_on', z.starts_on, 'until', z.until, 'notes', z.notes, 'by', z.author_name) order by z.created_at desc)
                from private.open_pauses(s.id) z), '[]'::jsonb),
    'since', (select t.starts_month from public.student_stays t where t.student_id = s.id and t.ends_month is null),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'body', n.body, 'teachers_see', n.teachers_see, 'by', n.author_name, 'at', n.created_at) order by n.created_at desc)
                from public.student_notes n where n.student_id = s.id and n.removed_at is null), '[]'::jsonb),
    'conduct', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'level', k.level, 'letter', k.letter, 'rule', r.name, 'happened_on', k.happened_on, 'reported_by', k.reported_by, 'facts', k.facts,
                  'student_version', k.student_version, 'measure', k.measure, 'family_told_on', k.family_told_on, 'evidence', k.evidence_path, 'by', k.author_name, 'at', k.created_at,
                  'voided_at', k.voided_at, 'voided_by', k.voided_name, 'void_reason', k.void_reason) order by k.happened_on desc, k.created_at desc)
                from public.conduct_records k join public.conduct_rules r on r.level = k.level and r.letter = k.letter where k.student_id = s.id), '[]'::jsonb),
    'exits', coalesce((select jsonb_agg(private.exit_json(k) order by k.created_at desc) from public.student_exits k where k.student_id = s.id), '[]'::jsonb),
    'history', coalesce((select jsonb_agg(jsonb_build_object('on', h.d, 'what', h.what, 'detail', h.detail) order by h.d desc, h.place) from (
        select (e.created_at at time zone 'America/Santo_Domingo')::date as d, e.kind as what, null::text as detail, 3 as place
          from public.admissions a join public.admission_events e on e.admission_id = a.id where a.student_id = s.id and e.kind in ('accepted', 'returned')
        union all select e.enrolled_on, 'joined', concat_ws(', ', l.name, x.name), 2 from public.enrollments e join public.classes q on q.id = e.class_id join public.levels l on l.id = q.level_id
          left join public.class_slots x on x.id = q.slot_id where e.student_id = s.id and e.enrolled_on is not null
        union all select e.ended_on, case when e.status = 'completed' then 'completed' else 'left_class' end, concat_ws(', ', l.name, x.name), 1 from public.enrollments e join public.classes q on q.id = e.class_id
          join public.levels l on l.id = q.level_id left join public.class_slots x on x.id = q.slot_id where e.student_id = s.id and e.ended_on is not null
        union all select z.starts_on, 'paused', case z.kind when 'pago' then 'Por pagos atrasados' else 'Por conducta' end, 2 from public.student_pauses z where z.student_id = s.id
        union all select least((z.lifted_at at time zone 'America/Santo_Domingo')::date, z.until), 'resumed', z.lifted_why, 1 from public.student_pauses z
          where z.student_id = s.id and (z.lifted_at is not null or z.until < private.today())
        union all select k.left_on, 'left_school', k.reason, 0 from public.student_exits k where k.student_id = s.id) h), '[]'::jsonb))
  from public.students s join public.schools c on c.id = s.school_id left join public.student_private p on p.student_id = s.id
  where s.id = p_student and private.is_school_admin(s.school_id) $$;

-- The delicate part, asked for apart. Who looked and when stays in the record.
create function public.student_sensitive(p_student uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.students;
begin
  select * into s from public.students where id = p_student;
  if s.id is null or private.is_school_admin(s.school_id) is not true then raise exception 'NO_ACCESS'; end if;
  insert into public.audit_log (actor, school_id, table_name, action, new_row) values (auth.uid(), s.school_id, 'student_private', 'VIEW', jsonb_build_object('student_id', s.id));
  return (select jsonb_build_object('national_id', p.national_id, 'education', p.education, 'religion', p.religion, 'congregation', p.congregation,
      'people', coalesce((select jsonb_agg(jsonb_build_object('name', g.full_name, 'national_id', g.national_id) order by x.is_primary desc, g.full_name)
                  from public.student_guardians x join public.guardians g on g.id = x.guardian_id where x.student_id = s.id), '[]'::jsonb))
    from (select 1) one left join public.student_private p on p.student_id = s.id);
end $$;

-- For the teacher.
create function public.my_students() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path, 'no_images', s.images_ok is false, 'paused', private.is_paused(s.id),
    'classes', private.student_classes(s.id, true)) order by s.full_name, s.student_code), '[]'::jsonb)
  from public.students s where private.teaches_now(s.id) $$;

create function public.student_card(p_student uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path, 'no_images', s.images_ok is false, 'paused', private.is_paused(s.id), 'age', private.student_age(p.birth_date),
    'classes', private.student_classes(s.id, true),
    'attendance', private.attendance_totals(s.id, true),
    'emergency', jsonb_build_object('other', p.emergency_contact, 'people', private.student_people(s.id, true)),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'body', n.body, 'by', n.author_name, 'at', n.created_at, 'mine', n.author_id is not distinct from auth.uid()) order by n.created_at desc)
                from public.student_notes n where n.student_id = s.id and n.teachers_see and n.removed_at is null), '[]'::jsonb))
  from public.students s left join public.student_private p on p.student_id = s.id
  where s.id = p_student and private.teaches_now(s.id) $$;

create function public.conduct_options() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'rules', (select jsonb_agg(jsonb_build_object('level', r.level, 'letter', r.letter, 'name', r.name) order by r.level, r.letter) from public.conduct_rules r where r.active),
    'measures', (select jsonb_agg(jsonb_build_object('level', m.level, 'name', m.name, 'needs_version', m.needs_version) order by m.level, m.position) from public.conduct_measures m)) $$;

-- ---------- What the screens change ----------
-- A teacher's note is always seen by the teachers of that student. The administration chooses.
create function public.add_student_note(p_student uuid, p_kind text, p_body text, p_teachers_see boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.students; v_admin boolean;
begin
  select * into s from public.students where id = p_student;
  v_admin := s.id is not null and private.is_school_admin(s.school_id);
  if s.id is null or not (v_admin or private.teaches_now(s.id)) then raise exception 'NO_ACCESS'; end if;
  if nullif(btrim(p_body), '') is null then raise exception 'NOTE_REQUIRED'; end if;
  if p_kind is null or p_kind not in ('Desempeño', 'Conducta', 'Familia', 'Reunión', 'Otra') or (not v_admin and p_kind not in ('Desempeño', 'Conducta')) then raise exception 'NOTE_KIND'; end if;
  insert into public.student_notes (school_id, student_id, kind, body, teachers_see, author_id, author_name)
  values (s.school_id, s.id, p_kind, btrim(left(p_body, 2000)), case when v_admin then coalesce(p_teachers_see, false) else true end, auth.uid(), private.my_name());
end $$;

-- Hidden, not erased. A teacher only takes off their own.
create function public.remove_student_note(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare n public.student_notes;
begin
  select * into n from public.student_notes where id = p_id and removed_at is null for update;
  if n.id is null or not (private.is_school_admin(n.school_id) or (n.author_id = auth.uid() and private.teaches_now(n.student_id))) then raise exception 'NO_ACCESS'; end if;
  update public.student_notes set removed_at = now(), removed_name = private.my_name() where id = n.id;
end $$;

-- p_data: name, birth_date, gender, phone, email, address, emergency_contact, images ('si' or 'no'), guardian_name, guardian_relation, guardian_phone.
-- Only what is sent changes. Something sent empty is cleared, except the name.
create function public.correct_student(p_student uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.students := private.my_student(p_student); v_birth date; v_guardian uuid; v_others int;
begin
  if p_data ? 'name' and private.txt(p_data, 'name') is null then raise exception 'NAME_REQUIRED'; end if;
  if private.txt(p_data, 'birth_date') is not null then
    v_birth := (p_data ->> 'birth_date')::date;
    if v_birth > private.today() or v_birth < private.today() - interval '110 years' then raise exception 'BAD_BIRTH_DATE'; end if;
  end if;
  update public.students set full_name = coalesce(private.txt(p_data, 'name'), full_name),
    images_ok = case p_data ->> 'images' when 'si' then true when 'no' then false else images_ok end where id = s.id;
  insert into public.student_private (student_id, school_id) values (s.id, s.school_id) on conflict do nothing;
  update public.student_private set
    birth_date        = case when p_data ? 'birth_date' then v_birth else birth_date end,
    gender            = case when p_data ? 'gender' then private.txt(p_data, 'gender') else gender end,
    phone             = case when p_data ? 'phone' then private.txt(p_data, 'phone', 40) else phone end,
    email             = case when p_data ? 'email' then private.txt(p_data, 'email') else email end,
    neighborhood      = case when p_data ? 'address' then private.txt(p_data, 'address', 300) else neighborhood end,
    emergency_contact = case when p_data ? 'emergency_contact' then private.txt(p_data, 'emergency_contact') else emergency_contact end
  where student_id = s.id;
  if private.txt(p_data, 'guardian_name') is not null then
    select guardian_id into v_guardian from public.student_guardians where student_id = s.id order by is_primary desc limit 1;
    select count(*) into v_others from public.student_guardians where guardian_id = v_guardian and student_id <> s.id;
    -- A parent with two children is one record, so a different name here is a different person, not a new name for the other child's parent.
    if v_guardian is null or (v_others > 0 and not exists (select 1 from public.guardians where id = v_guardian and private.plain_name(full_name) = private.plain_name(p_data ->> 'guardian_name'))) then
      update public.student_guardians set is_primary = false where student_id = s.id;
      insert into public.guardians (school_id, full_name, phone) values (s.school_id, private.txt(p_data, 'guardian_name'), private.txt(p_data, 'guardian_phone', 40)) returning id into v_guardian;
      insert into public.student_guardians (student_id, guardian_id, school_id, relationship, is_primary, is_emergency_contact) values (s.id, v_guardian, s.school_id, private.txt(p_data, 'guardian_relation'), true, true);
    else
      update public.guardians set full_name = private.txt(p_data, 'guardian_name'), phone = case when p_data ? 'guardian_phone' then private.txt(p_data, 'guardian_phone', 40) else phone end where id = v_guardian;
      update public.student_guardians set relationship = case when p_data ? 'guardian_relation' then private.txt(p_data, 'guardian_relation') else relationship end where student_id = s.id and guardian_id = v_guardian;
    end if;
  end if;
end $$;

create function private.check_measure(p_level text, p_measure text, p_version text) returns void
language plpgsql stable security definer set search_path = '' as $$
declare v_needs boolean;
begin
  select needs_version into v_needs from public.conduct_measures where level = p_level and name = p_measure;
  if v_needs is null then raise exception 'CONDUCT_INCOMPLETE'; end if;
  if v_needs and nullif(btrim(p_version), '') is null then raise exception 'VERSION_REQUIRED'; end if;
end $$;

-- p_data: level, letter, happened_on, reported_by, facts, student_version, measure, family_told_on, evidence.
create function public.save_conduct(p_id uuid, p_student uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.students := private.my_student(p_student); v_on date := private.txt(p_data, 'happened_on')::date; v_told date := private.txt(p_data, 'family_told_on')::date; v_file text := private.txt(p_data, 'evidence', 300);
begin
  if p_id is null then raise exception 'CONDUCT_INCOMPLETE'; end if;
  if exists (select 1 from public.conduct_records where id = p_id) then
    if not exists (select 1 from public.conduct_records where id = p_id and student_id = s.id) then raise exception 'NO_ACCESS'; end if;
    return;
  end if;
  if private.txt(p_data, 'facts', 4000) is null or v_on is null
    or not exists (select 1 from public.conduct_rules where level = p_data ->> 'level' and letter = p_data ->> 'letter' and active) then raise exception 'CONDUCT_INCOMPLETE'; end if;
  if v_on > private.today() or v_told > private.today() or v_told < v_on then raise exception 'BAD_CONDUCT_DATE'; end if;
  perform private.check_measure(p_data ->> 'level', p_data ->> 'measure', p_data ->> 'student_version');
  if v_file is not null and (private.can_manage_evidence(v_file) is not true or v_file not like concat(s.school_id, '/conduct/', s.id, '/%') or private.evidence_in_use(v_file)
    or not exists (select 1 from storage.objects where bucket_id = 'conduct' and name = v_file)) then raise exception 'BAD_FILE'; end if;
  insert into public.conduct_records (id, school_id, student_id, level, letter, happened_on, reported_by, facts, student_version, measure, family_told_on, evidence_path, author_id, author_name)
  values (p_id, s.school_id, s.id, p_data ->> 'level', p_data ->> 'letter', v_on, private.txt(p_data, 'reported_by'), private.txt(p_data, 'facts', 4000), private.txt(p_data, 'student_version', 4000),
    p_data ->> 'measure', v_told, v_file, auth.uid(), private.my_name());
end $$;

-- After the fact: the student's version, the decision and when the family knew. What happened is not touched.
create function public.decide_conduct(p_id uuid, p_version text, p_measure text, p_family_told_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare k public.conduct_records;
begin
  select * into k from public.conduct_records where id = p_id for update;
  if k.id is null or private.is_school_admin(k.school_id) is not true then raise exception 'NO_ACCESS'; end if;
  if k.voided_at is not null then raise exception 'ALREADY_VOID'; end if;
  if p_family_told_on > private.today() or p_family_told_on < k.happened_on then raise exception 'BAD_CONDUCT_DATE'; end if;
  perform private.check_measure(k.level, p_measure, p_version);
  update public.conduct_records set student_version = nullif(btrim(left(p_version, 4000)), ''), measure = p_measure, family_told_on = p_family_told_on where id = k.id;
end $$;

-- It was not so, or it was written on the wrong person. It stays crossed out, with the reason.
create function public.void_conduct(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare k public.conduct_records;
begin
  select * into k from public.conduct_records where id = p_id for update;
  if k.id is null or private.is_school_admin(k.school_id) is not true then raise exception 'NO_ACCESS'; end if;
  if k.voided_at is not null then raise exception 'ALREADY_VOID'; end if;
  if nullif(btrim(p_reason), '') is null then raise exception 'REASON_REQUIRED'; end if;
  if exists (select 1 from public.student_exits where conduct_id = k.id and may_return <> 'si') then raise exception 'CONDUCT_IN_EXIT'; end if;
  update public.conduct_records set voided_at = now(), voided_name = private.my_name(), void_reason = btrim(left(p_reason, 300)) where id = k.id;
end $$;

-- kind: pago (only with three months unpaid) or conducta (only with a serious or very serious record). p_until is the last day, or empty.
create function public.pause_student(p_student uuid, p_kind text, p_until date, p_notes text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.students := private.my_student(p_student);
begin
  if s.status <> 'active' then raise exception 'ACCOUNT_CHANGED'; end if;
  if p_kind is null or p_kind not in ('pago', 'conducta') or nullif(btrim(p_notes), '') is null then raise exception 'REASON_REQUIRED'; end if;
  if p_until < private.today() then raise exception 'BAD_PAUSE_DATE'; end if;
  if p_kind = 'pago' and private.months_behind(s.id) < 3 then raise exception 'PAUSE_TOO_EARLY'; end if;
  if p_kind = 'conducta' and not exists (select 1 from public.conduct_records where student_id = s.id and voided_at is null and level <> 'leve') then raise exception 'CONDUCT_REQUIRED'; end if;
  -- One that already ran out is closed, to make room for the new one.
  update public.student_pauses set lifted_at = now(), lifted_name = 'Sistema', lifted_why = 'Se cumplió la fecha' where student_id = s.id and kind = p_kind and lifted_at is null and until < private.today();
  if exists (select 1 from public.student_pauses where student_id = s.id and kind = p_kind and lifted_at is null) then raise exception 'ALREADY_PAUSED'; end if;
  insert into public.student_pauses (school_id, student_id, kind, starts_on, until, notes, author_id, author_name)
  values (s.school_id, s.id, p_kind, private.today(), p_until, btrim(left(p_notes, 1000)), auth.uid(), private.my_name());
end $$;

create function public.lift_pause(p_id uuid, p_why text) returns void
language plpgsql security definer set search_path = '' as $$
declare z public.student_pauses;
begin
  select * into z from public.student_pauses where id = p_id for update;
  if z.id is null or private.is_school_admin(z.school_id) is not true then raise exception 'NO_ACCESS'; end if;
  if z.lifted_at is not null then raise exception 'ACCOUNT_CHANGED'; end if;
  if nullif(btrim(p_why), '') is null then raise exception 'REASON_REQUIRED'; end if;
  update public.student_pauses set lifted_at = now(), lifted_name = private.my_name(), lifted_why = btrim(left(p_why, 300)) where id = z.id;
end $$;

-- Paid every month that was behind: back to class without anyone having to remember it.
create function private.paid_up() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.months_behind(new.student_id) = 0 then
    update public.student_pauses set lifted_at = now(), lifted_name = private.my_name(), lifted_why = 'Se puso al día' where student_id = new.student_id and kind = 'pago' and lifted_at is null;
  end if;
  return null;
end $$;
create trigger paid_up after insert on public.payment_lines for each row execute function private.paid_up();

-- p_data: kind, left_on, last_month, reason, told_by, notes, conduct_id, may_return.
create function public.withdraw_from_school(p_student uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.students := private.my_student(p_student); t public.student_stays; k public.student_exits; r public.conduct_records;
  v_kind text := p_data ->> 'kind'; v_on date := private.txt(p_data, 'left_on')::date; v_last date := private.txt(p_data, 'last_month')::date; v_reason text := private.txt(p_data, 'reason');
  v_notes text := private.txt(p_data, 'notes', 2000); v_return text := coalesce(private.txt(p_data, 'may_return'), 'si'); v_classes text[]; v_owed numeric; v_num int; v_code text;
begin
  select * into t from public.student_stays where student_id = s.id and ends_month is null;
  if s.status <> 'active' or t.id is null then raise exception 'ACCOUNT_CHANGED'; end if;
  if v_kind = 'disciplina' then
    select * into r from public.conduct_records where id = private.txt(p_data, 'conduct_id')::uuid and student_id = s.id and voided_at is null;
    if r.id is null or r.level = 'leve' then raise exception 'CONDUCT_REQUIRED'; end if;
    if r.student_version is null then raise exception 'VERSION_REQUIRED'; end if;
    v_reason := 'Medida disciplinaria';
  elsif v_kind = 'familia' then
    if v_reason is null then raise exception 'REASON_REQUIRED'; end if;
    if v_reason not in ('Salida consensuada (familia / estudiante)', 'Mudanza o traslado fuera de la ciudad', 'Carga académica (universidad / colegio)', 'Carga laboral / cambio de turno',
      'Motivo económico / situación familiar', 'Salud', 'Cambio de horario', 'Abandono / inasistencia prolongada sin respuesta', 'Inconformidad o retiro sin aviso', 'Otros') then raise exception 'REASON_REQUIRED'; end if;
    if v_reason = 'Otros' and v_notes is null then raise exception 'EXPLAIN_OTHER'; end if;
  else raise exception 'REASON_REQUIRED'; end if;
  if v_return not in ('si', 'autorizacion', 'no') then raise exception 'REASON_REQUIRED'; end if;
  if v_on is null or v_on > private.today() or v_on < private.today() - 90 then raise exception 'BAD_EXIT_DATE'; end if;
  if v_last is null or extract(day from v_last) <> 1 or v_last < (t.starts_month - interval '1 month')::date or v_last > greatest(private.this_month(), t.starts_month) then raise exception 'BAD_LAST_MONTH'; end if;

  perform 1 from public.schools where id = s.school_id for no key update;
  select coalesce(array_agg(concat_ws(', ', case l.subject when 'English' then 'Inglés' else l.subject end, l.name) order by l.position), '{}') into v_classes
    from public.enrollments e join public.classes c on c.id = e.class_id join public.levels l on l.id = c.level_id where e.student_id = s.id and e.status = 'active';
  update public.student_stays set ends_month = v_last, end_reason = v_reason, pays_enrollment = pays_enrollment
      and (v_last >= starts_month or exists (select 1 from public.payment_lines l where l.stay_id = t.id and l.counts and l.month is null)) where id = t.id;
  -- Teachers can read the enrollments of their class, so the reason is not written there.
  update public.enrollments set status = 'withdrawn', ended_on = v_on, status_reason = 'Dejó la academia' where student_id = s.id and status = 'active';
  delete from public.class_waitlist where student_id = s.id;
  update public.student_pauses set lifted_at = now(), lifted_name = private.my_name(), lifted_why = 'Dejó la academia' where student_id = s.id and lifted_at is null;
  update public.students set status = 'inactive' where id = s.id;
  select coalesce(sum(c.amount + c.late_fee), 0) into v_owed from private.charges(s.id) c where c.old;

  insert into private.code_counters as n values (s.school_id, 'exit', 1) on conflict (school_id, kind) do update set last_num = n.last_num + 1 returning last_num into v_num;
  select code || '-S' || lpad(v_num::text, greatest(4, length(v_num::text)), '0') into v_code from public.schools where id = s.school_id;
  insert into public.student_exits (school_id, student_id, stay_id, exit_code, kind, left_on, last_month, reason, told_by, notes, conduct_id, may_return, owed, entered_on, classes, author_id, author_name)
  values (s.school_id, s.id, t.id, v_code, v_kind, v_on, v_last, v_reason, private.txt(p_data, 'told_by'), v_notes, r.id, v_return, v_owed,
    (select min(enrolled_on) from public.enrollments where student_id = s.id and enrolled_on >= coalesce((select max(x.left_on) from public.student_exits x where x.student_id = s.id), '-infinity'::date)),
    v_classes, auth.uid(), private.my_name()) returning * into k;
  return private.exit_json(k);
end $$;

-- The button the payments screen has today keeps working, and leaves the same record.
create or replace function public.student_left(p_student uuid, p_last date, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_reason text := nullif(btrim(p_reason), '');
begin
  perform public.withdraw_from_school(p_student, jsonb_build_object('kind', 'familia', 'left_on', private.today(), 'last_month', p_last,
    'reason', case v_reason when 'Económico' then 'Motivo económico / situación familiar' when 'Se mudó' then 'Mudanza o traslado fuera de la ciudad'
      when 'No regresó' then 'Abandono / inasistencia prolongada sin respuesta' when 'Cambio de horario' then v_reason when 'Salud' then v_reason else case when v_reason is not null then 'Otros' end end,
    'notes', 'Registrado en Cobros: ' || v_reason));
end $$;

-- ---------- Coming back ----------
create function private.return_rule(p_student uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select may_return from public.student_exits where student_id = p_student order by created_at desc limit 1), 'si') $$;

create function private.check_return() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.return_rule(new.id) <> 'si' then raise exception 'RETURN_BLOCKED'; end if;
  return new;
end $$;
create trigger check_return before update of status on public.students for each row when (new.status = 'active' and old.status is distinct from new.status) execute function private.check_return();

-- Changes whether someone who already left may come back. Why is written in the file, only for the administration.
create function public.set_return(p_student uuid, p_rule text, p_why text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.students := private.my_student(p_student); v_id uuid;
begin
  if p_rule is null or p_rule not in ('si', 'autorizacion', 'no') or nullif(btrim(p_why), '') is null then raise exception 'REASON_REQUIRED'; end if;
  select id into v_id from public.student_exits where student_id = s.id order by created_at desc limit 1;
  if v_id is null or s.status = 'active' then raise exception 'ACCOUNT_CHANGED'; end if;
  update public.student_exits set may_return = p_rule where id = v_id;
  insert into public.student_notes (school_id, student_id, kind, body, author_id, author_name)
  values (s.school_id, s.id, 'Otra', case p_rule when 'si' then 'Puede regresar. ' when 'no' then 'No se recibe de nuevo. ' else 'Solo regresa con autorización. ' end || btrim(left(p_why, 1000)), auth.uid(), private.my_name());
end $$;

-- Same as 0010, and now it says whether the person who already existed may come back.
create or replace function public.accept_admission(p_id uuid, p_student uuid default null, p_confirm boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.admissions := private.my_admission(p_id); v public.students; v_same jsonb; v_guardian uuid;
begin
  if a.stage not in ('new', 'visit') then raise exception 'WRONG_STEP'; end if;
  if p_student is null and not coalesce(p_confirm, false) then
    select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'birth_date', p.birth_date, 'active', s.status = 'active', 'may_return', private.return_rule(s.id)) order by s.student_code) into v_same
    from public.students s left join public.student_private p on p.student_id = s.id
    where s.school_id = a.school_id and (private.plain_name(s.full_name) = private.plain_name(a.full_name)
      or regexp_replace(p.national_id, '\D', '', 'g') = nullif(regexp_replace(a.national_id, '\D', '', 'g'), ''));
    if v_same is not null then return jsonb_build_object('same', v_same); end if;
  end if;
  if p_student is null then
    insert into public.students (school_id, full_name, images_ok) values (a.school_id, a.full_name, a.images_ok) returning * into v;
  else
    update public.students set status = 'active', images_ok = a.images_ok where id = p_student and school_id = a.school_id returning * into v;
    if v.id is null then raise exception 'NO_ACCESS'; end if;
  end if;
  insert into public.student_private as p (student_id, school_id, birth_date, gender, phone, email, neighborhood, education, religion, congregation, national_id, emergency_contact, internet, devices)
  values (v.id, a.school_id, a.birth_date, a.gender, a.phone, a.email, a.address, a.schooling, a.religion, a.congregation, a.national_id, a.emergency_contact, a.internet, a.devices)
  on conflict (student_id) do update set birth_date = excluded.birth_date, gender = excluded.gender, phone = excluded.phone, email = coalesce(excluded.email, p.email),
    neighborhood = coalesce(excluded.neighborhood, p.neighborhood), education = coalesce(excluded.education, p.education), religion = excluded.religion, congregation = excluded.congregation,
    national_id = coalesce(excluded.national_id, p.national_id), emergency_contact = coalesce(excluded.emergency_contact, p.emergency_contact), internet = coalesce(excluded.internet, p.internet),
    devices = excluded.devices;
  if a.guardian_name is not null then
    -- The same parent with two children is one record.
    select g.id into v_guardian from public.guardians g where g.school_id = a.school_id
      and regexp_replace(g.national_id, '\D', '', 'g') = nullif(regexp_replace(a.guardian_id, '\D', '', 'g'), '') limit 1;
    if v_guardian is null then
      insert into public.guardians (school_id, full_name, phone, national_id, address) values (a.school_id, a.guardian_name, a.guardian_phone, a.guardian_id, a.address) returning id into v_guardian;
    else update public.guardians set phone = a.guardian_phone where id = v_guardian;
    end if;
    update public.student_guardians set is_primary = false where student_id = v.id and guardian_id <> v_guardian;
    insert into public.student_guardians (student_id, guardian_id, school_id, relationship, is_primary, is_emergency_contact)
    values (v.id, v_guardian, a.school_id, a.guardian_relation, true, true)
    on conflict (student_id, guardian_id) do update set relationship = excluded.relationship, is_primary = true;
  end if;
  update public.admissions set stage = 'accepted', student_id = v.id where id = a.id;
  perform private.log_admission(a.id, case when p_student is null then 'accepted' else 'returned' end, v.student_code);
  return jsonb_build_object('id', v.id, 'code', v.student_code);
end $$;

-- Same as 0010, and the teacher sees who is on a pause before taking attendance.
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
      select jsonb_agg(jsonb_build_object('id', st.id, 'code', st.student_code, 'name', st.full_name, 'photo', st.photo_path, 'no_images', st.images_ok is false, 'paused', private.is_paused(st.id),
               'status', a.status, 'notes', a.notes) order by st.full_name, st.student_code)
      from public.enrollments e
      join public.students st on st.id = e.student_id
      left join public.attendance a on a.student_id = e.student_id and a.session_id = (select id from ses)
      where e.class_id = p_class and (e.status = 'active' or a.student_id is not null)), '[]'::jsonb));
$$;

-- ---------- Who may call what ----------
revoke execute on function private.teaches_now(uuid), private.can_manage_evidence(text), private.evidence_in_use(text), private.attendance_totals(uuid, boolean), private.student_classes(uuid, boolean),
  private.student_people(uuid, boolean), private.student_age(date), private.exit_json(public.student_exits), private.check_measure(text, text, text), private.return_rule(uuid), private.check_return(),
  private.months_behind(uuid), private.pay_alert(int), private.open_pauses(uuid), private.is_paused(uuid), private.paid_up() from public;
grant execute on function private.is_paused(uuid) to authenticated;                                         -- the attendance list uses it
grant execute on function private.can_manage_evidence(text), private.evidence_in_use(text) to authenticated;   -- the storage rules use them
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in
    ('student_directory', 'student_file', 'student_sensitive', 'my_students', 'student_card', 'conduct_options', 'add_student_note', 'remove_student_note', 'correct_student', 'save_conduct', 'decide_conduct',
     'void_conduct', 'pause_student', 'lift_pause', 'withdraw_from_school', 'student_left', 'set_return', 'accept_admission') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;
