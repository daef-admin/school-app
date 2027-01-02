-- The pauses from classes. Run once, after 0014_student_file.sql.
--
-- The test database got an early copy of 0014, from before the pauses were written. This adds only what that copy did not have.
-- On a database that already has the whole 0014 it changes nothing. It checks itself at the end: if any piece is not as tested, it undoes everything.
begin;

-- ---------- The table ----------
create table if not exists public.student_pauses (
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
create index if not exists student_pauses_student_id_idx on public.student_pauses (student_id);
create index if not exists student_pauses_school_id_idx on public.student_pauses (school_id);
create unique index if not exists one_open_pause on public.student_pauses (student_id, kind) where lifted_at is null;

alter table public.student_pauses enable row level security;
revoke all on public.student_pauses from anon, authenticated;
grant select on public.student_pauses to authenticated;
grant all on public.student_pauses to service_role;
drop policy if exists read on public.student_pauses;
create policy read on public.student_pauses for select to authenticated using (private.is_school_admin(school_id));
drop trigger if exists audit on public.student_pauses;
create trigger audit after insert or update or delete on public.student_pauses for each row execute function private.audit();

-- ---------- Functions, the same text as in 0014 ----------
create or replace function private.months_behind(p_student uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from private.charges(p_student) c where not c.old and c.month < private.this_month() $$;

create or replace function private.pay_alert(p_behind int) returns text
language sql immutable set search_path = '' as $$ select case when p_behind >= 3 then 'pausa' when p_behind = 2 then 'aviso' else 'bien' end $$;

create or replace function private.open_pauses(p_student uuid) returns setof public.student_pauses
language sql stable security definer set search_path = '' as $$
  select * from public.student_pauses where student_id = p_student and lifted_at is null and starts_on <= private.today() and (until is null or until >= private.today()) $$;

create or replace function private.is_paused(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.open_pauses(p_student))
    and (private.teaches_now(p_student) or exists (select 1 from public.students s where s.id = p_student and private.is_school_admin(s.school_id))) $$;

create or replace function public.student_directory() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path, 'school', c.name, 'active', s.status = 'active',
    'paused', private.is_paused(s.id), 'pay_alert', private.pay_alert(private.months_behind(s.id)),
    'classes', coalesce((select jsonb_agg(l.name order by l.position) from public.enrollments e join public.classes q on q.id = e.class_id join public.levels l on l.id = q.level_id
                where e.student_id = s.id and e.status = 'active'), '[]'::jsonb)) order by s.status <> 'active', s.full_name, s.student_code), '[]'::jsonb)
  from public.students s join public.schools c on c.id = s.school_id where private.is_school_admin(s.school_id) $$;

create or replace function public.student_file(p_student uuid) returns jsonb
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

create or replace function public.my_students() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path, 'no_images', s.images_ok is false, 'paused', private.is_paused(s.id),
    'classes', private.student_classes(s.id, true)) order by s.full_name, s.student_code), '[]'::jsonb)
  from public.students s where private.teaches_now(s.id) $$;

create or replace function public.student_card(p_student uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path, 'no_images', s.images_ok is false, 'paused', private.is_paused(s.id), 'age', private.student_age(p.birth_date),
    'classes', private.student_classes(s.id, true),
    'attendance', private.attendance_totals(s.id, true),
    'emergency', jsonb_build_object('other', p.emergency_contact, 'people', private.student_people(s.id, true)),
    'notes', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'body', n.body, 'by', n.author_name, 'at', n.created_at, 'mine', n.author_id is not distinct from auth.uid()) order by n.created_at desc)
                from public.student_notes n where n.student_id = s.id and n.teachers_see and n.removed_at is null), '[]'::jsonb))
  from public.students s left join public.student_private p on p.student_id = s.id
  where s.id = p_student and private.teaches_now(s.id) $$;

create or replace function public.pause_student(p_student uuid, p_kind text, p_until date, p_notes text) returns void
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

create or replace function public.lift_pause(p_id uuid, p_why text) returns void
language plpgsql security definer set search_path = '' as $$
declare z public.student_pauses;
begin
  select * into z from public.student_pauses where id = p_id for update;
  if z.id is null or private.is_school_admin(z.school_id) is not true then raise exception 'NO_ACCESS'; end if;
  if z.lifted_at is not null then raise exception 'ACCOUNT_CHANGED'; end if;
  if nullif(btrim(p_why), '') is null then raise exception 'REASON_REQUIRED'; end if;
  update public.student_pauses set lifted_at = now(), lifted_name = private.my_name(), lifted_why = btrim(left(p_why, 300)) where id = z.id;
end $$;

create or replace function private.paid_up() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.months_behind(new.student_id) = 0 then
    update public.student_pauses set lifted_at = now(), lifted_name = private.my_name(), lifted_why = 'Se puso al día' where student_id = new.student_id and kind = 'pago' and lifted_at is null;
  end if;
  return null;
end $$;

create or replace function public.withdraw_from_school(p_student uuid, p_data jsonb) returns jsonb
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

drop trigger if exists paid_up on public.payment_lines;
create trigger paid_up after insert on public.payment_lines for each row execute function private.paid_up();

-- ---------- Who may call what ----------
revoke execute on function private.months_behind(uuid), private.pay_alert(int), private.open_pauses(uuid), private.is_paused(uuid), private.paid_up() from public;
grant execute on function private.is_paused(uuid) to authenticated;   -- the attendance list uses it
revoke execute on function public.pause_student(uuid, text, date, text), public.lift_pause(uuid, text), public.student_directory(), public.student_file(uuid), public.my_students(), public.student_card(uuid),
  public.withdraw_from_school(uuid, jsonb) from public, anon;
grant execute on function public.pause_student(uuid, text, date, text), public.lift_pause(uuid, text), public.student_directory(), public.student_file(uuid), public.my_students(), public.student_card(uuid),
  public.withdraw_from_school(uuid, jsonb) to authenticated;

-- ---------- Check: everything from 0014 and this file is as tested ----------
do $check$
declare wrong text;
begin
  select string_agg(e.f, ', ') into wrong from (values
      ('private.attendance_totals','ddef8839'), ('private.can_manage_evidence','e8e6ea7c'), ('private.check_measure','772a9eb3'),
      ('private.check_return','05760590'), ('private.evidence_in_use','1a2801ac'), ('private.exit_json','6b394eac'),
      ('private.is_paused','514a2b2a'), ('private.months_behind','a2bee611'), ('private.open_pauses','ac292fda'),
      ('private.paid_up','91682c1b'), ('private.pay_alert','a1ab2261'), ('private.return_rule','9ecb3cf6'),
      ('private.student_age','7e882894'), ('private.student_classes','238e766c'), ('private.student_people','6d4a0a87'),
      ('private.teaches_now','92c431e3'), ('public.accept_admission','f1680de5'), ('public.add_student_note','0d45707a'),
      ('public.attendance_sheet','222740ef'), ('public.conduct_options','bd26d6db'), ('public.correct_student','0b4764bd'),
      ('public.decide_conduct','0ec4dc32'), ('public.lift_pause','3bf933bd'), ('public.my_students','6afedf08'),
      ('public.pause_student','28f2e06c'), ('public.remove_student_note','c1cc8916'), ('public.save_conduct','c353afe2'),
      ('public.set_return','ed7b57c9'), ('public.student_card','a78269ed'), ('public.student_directory','7a3db34d'),
      ('public.student_file','3a1688f0'), ('public.student_left','764bbef1'), ('public.student_sensitive','592e0aa2'),
      ('public.void_conduct','df7657eb'), ('public.withdraw_from_school','709a2d35')) e(f, h)
    where not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname || '.' || p.proname = e.f and substr(md5(replace(p.prosrc, chr(13), '')), 1, 8) = e.h);
  if wrong is not null then raise exception 'No se cambió nada. Funciones distintas: %', wrong; end if;
  select string_agg(e.t || ' (' || coalesce(c.cols, 'no existe') || ')', '; ') into wrong from (values
      ('conduct_measures', 'b9809447'), ('conduct_records', '53ac070d'), ('conduct_rules', 'e1f6402b'), ('student_exits', '77bae60b'), ('student_notes', '2013c8f6'), ('student_pauses', '3c2ca161')) e(t, h)
    left join lateral (select string_agg(x.column_name || ' ' || x.data_type || ' ' || x.is_nullable, ', ' order by x.column_name) as cols from information_schema.columns x
      where x.table_schema = 'public' and x.table_name = e.t) c on true
    where substr(md5(coalesce(c.cols, '')), 1, 8) <> e.h;
  if wrong is not null then raise exception 'No se cambió nada. Tablas distintas: %', wrong; end if;
end $check$;

commit;
select 'Listo: pausas instaladas y todo revisado' as resultado;
