-- No suspensions for conduct: a serious fault that takes a student out of class is a full exit. Run once, after 0016_suspension_months.sql.
--
--   * A suspension exists only for late payment.
--   * For conduct, the measures that kept a student out for some days are replaced by the exit: Desvinculación.
--   * The exit still needs a serious fault on file and the student's own version. From then on no more months are charged, as in any exit.
--   * Nothing already on file is rewritten.
begin;
do $$ begin
  if to_regprocedure('private.suspended_month(uuid, date, int)') is null then raise exception 'No se cambió nada. Primero ejecuta 0016_suspension_months.sql'; end if;
end $$;

alter table public.conduct_measures add column active boolean not null default true;
update public.conduct_measures set active = false where name in ('Suspensión temporal', 'Suspensión preventiva', 'Salida definitiva');
insert into public.conduct_measures (level, name, needs_version, position) values ('grave', 'Desvinculación', true, 9), ('gravisima', 'Desvinculación', true, 5);

create or replace function private.check_measure(p_level text, p_measure text, p_version text) returns void
language plpgsql stable security definer set search_path = '' as $$
declare v_needs boolean;
begin
  select needs_version into v_needs from public.conduct_measures where level = p_level and name = p_measure and active;
  if v_needs is null then raise exception 'CONDUCT_INCOMPLETE'; end if;
  if v_needs and nullif(btrim(p_version), '') is null then raise exception 'VERSION_REQUIRED'; end if;
end $$;

create or replace function public.conduct_options() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'rules', (select jsonb_agg(jsonb_build_object('level', r.level, 'letter', r.letter, 'name', r.name) order by r.level, r.letter) from public.conduct_rules r where r.active),
    'measures', (select jsonb_agg(jsonb_build_object('level', m.level, 'name', m.name, 'needs_version', m.needs_version) order by m.level, m.position) from public.conduct_measures m where m.active)) $$;

create or replace function public.pause_student(p_student uuid, p_kind text, p_until date, p_notes text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.students := private.my_student(p_student);
begin
  if s.status <> 'active' then raise exception 'ACCOUNT_CHANGED'; end if;
  if p_kind is distinct from 'pago' or nullif(btrim(p_notes), '') is null then raise exception 'REASON_REQUIRED'; end if;
  if p_until < private.today() then raise exception 'BAD_PAUSE_DATE'; end if;
  if private.months_behind(s.id) < 3 then raise exception 'PAUSE_TOO_EARLY'; end if;
  -- One that already ran out is closed, to make room for the new one.
  update public.student_pauses set lifted_at = now(), lifted_name = 'Sistema', lifted_why = 'Se cumplió la fecha' where student_id = s.id and kind = p_kind and lifted_at is null and until < private.today();
  if exists (select 1 from public.student_pauses where student_id = s.id and kind = p_kind and lifted_at is null) then raise exception 'ALREADY_PAUSED'; end if;
  insert into public.student_pauses (school_id, student_id, kind, starts_on, until, notes, author_id, author_name)
  values (s.school_id, s.id, p_kind, private.today(), p_until, btrim(left(p_notes, 1000)), auth.uid(), private.my_name());
end $$;

-- Same as 0015, and the fault that caused the exit says so.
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
  update public.conduct_records set measure = 'Desvinculación' where id = r.id;
  select coalesce(sum(c.amount + c.late_fee), 0) into v_owed from private.charges(s.id) c where c.old;

  insert into private.code_counters as n values (s.school_id, 'exit', 1) on conflict (school_id, kind) do update set last_num = n.last_num + 1 returning last_num into v_num;
  select code || '-S' || lpad(v_num::text, greatest(4, length(v_num::text)), '0') into v_code from public.schools where id = s.school_id;
  insert into public.student_exits (school_id, student_id, stay_id, exit_code, kind, left_on, last_month, reason, told_by, notes, conduct_id, may_return, owed, entered_on, classes, author_id, author_name)
  values (s.school_id, s.id, t.id, v_code, v_kind, v_on, v_last, v_reason, private.txt(p_data, 'told_by'), v_notes, r.id, v_return, v_owed,
    (select min(enrolled_on) from public.enrollments where student_id = s.id and enrolled_on >= coalesce((select max(x.left_on) from public.student_exits x where x.student_id = s.id), '-infinity'::date)),
    v_classes, auth.uid(), private.my_name()) returning * into k;
  return private.exit_json(k);
end $$;

revoke execute on function private.check_measure(text, text, text) from public;
revoke execute on function public.conduct_options(), public.pause_student(uuid, text, date, text), public.withdraw_from_school(uuid, jsonb) from public, anon;
grant execute on function public.conduct_options(), public.pause_student(uuid, text, date, text), public.withdraw_from_school(uuid, jsonb) to authenticated;
commit;
select 'Listo: por conducta no hay suspensión, solo desvinculación' as resultado;
