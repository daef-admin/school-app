-- Student admission: public form, review by the administration, and creating the student. Run once, after 0009_public_job_form.sql.
--
-- What this file enforces:
--   * Each school's form starts CLOSED. A visitor without an account can only send: never read or change anything.
--   * Someone under 18 needs a parent or guardian, who gives the consent.
--   * Religion is asked to know how many Church members the program serves. "I prefer not to say" is always valid,
--     it never affects admission, and only the administration sees it.
--   * Saying no to class photos and videos never stops the admission. Teachers see only that mark, so they can give notice before recording.
--   * Accepting creates the student with an automatic code, or brings back the one who already existed. Never both.
-- Payments, the enrollment fee included, come in the next file.
begin;

alter table public.schools add column admissions_open boolean not null default false;
alter table public.schools add column congregations text[] not null default '{}';
update public.schools set congregations = array['Torre Alta', 'Miramar', 'Invi', 'San Felipe', 'Playa Oeste', 'San Marcos'] where code = 'POP';

alter table public.students add column images_ok boolean;          -- empty = nobody has asked yet
alter table public.student_private add column national_id text;
alter table public.student_private add column emergency_contact text;
alter table public.student_private add column internet text;
alter table public.student_private add column devices text[] not null default '{}';

create type public.admission_stage as enum ('new', 'visit', 'waiting', 'accepted', 'declined');
create table public.admissions (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.schools (id),
  created_at        timestamptz not null default now(),
  stage             public.admission_stage not null default 'new',
  stage_before      public.admission_stage,
  full_name         text not null,
  birth_date        date not null,
  gender            text not null check (gender in ('Femenino', 'Masculino')),
  national_id       text,
  phone             text not null,                       -- the guardian's, when the student has none
  email             text,
  address           text,
  emergency_contact text,
  guardian_name     text,
  guardian_relation text,
  guardian_phone    text,
  guardian_id       text,
  subjects          text[] not null check (cardinality(subjects) > 0 and subjects <@ array['English', 'Tecnología']),
  slot_id           uuid,                                -- preferred shift; empty = any
  experience        boolean not null default false,
  wants_test        boolean not null default false,
  returning_student boolean not null default false,
  schooling         text,
  internet          text,
  devices           text[] not null default '{}',
  religion          text not null check (religion in ('lds', 'other', 'none', 'private')),
  congregation      text,
  images_ok         boolean not null,
  consent_at        timestamptz not null,
  consent_by        text not null,
  visit_at          timestamptz,
  test_result       text,
  student_id        uuid,
  unique (id, school_id),
  foreign key (slot_id, school_id)    references public.class_slots (id, school_id),
  foreign key (student_id, school_id) references public.students (id, school_id)
);
create index on public.admissions (school_id, stage);
create index on public.admissions (student_id);

create table public.admission_events (
  id           bigint generated always as identity primary key,
  admission_id uuid not null,
  school_id    uuid not null,
  kind         text not null,
  detail       text,
  actor_id     uuid references public.profiles (id) on delete set null,
  actor_name   text not null,
  created_at   timestamptz not null default now(),
  foreign key (admission_id, school_id) references public.admissions (id, school_id) on delete cascade
);
create index on public.admission_events (admission_id);
create index on public.admission_events (school_id);

-- Only to count how many arrive from one place. The address is kept as a secret code, for two days.
create table private.admission_hits (
  id         bigint generated always as identity primary key,
  ip_code    text,
  created_at timestamptz not null default now()
);
create index on private.admission_hits (created_at);
alter table private.admission_hits enable row level security;

do $$
declare t text;
begin
  foreach t in array array['admissions', 'admission_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy read on public.%I for select to authenticated using (private.is_school_admin(school_id))', t);
  end loop;
end $$;
create trigger audit after insert or update or delete on public.admissions for each row execute function private.audit();

-- ---------- Helpers ----------
create function private.log_admission(p_id uuid, p_kind text, p_detail text default null, p_who text default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.admission_events (admission_id, school_id, kind, detail, actor_id, actor_name)
  select a.id, a.school_id, p_kind, p_detail, auth.uid(), coalesce(p_who, private.my_name()) from public.admissions a where a.id = p_id $$;

create function private.is_minor(p_birth date) returns boolean
language sql stable set search_path = '' as $$ select p_birth > (private.today() - interval '18 years')::date $$;

create function private.txt_list(p jsonb, k text, p_allowed text[]) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(distinct x), '{}') from jsonb_array_elements_text(case when jsonb_typeof(p -> k) = 'array' then p -> k else '[]'::jsonb end) x where x = any (p_allowed) $$;

-- One door for the public form (p_id empty) and for the administration's corrections, with the same rules.
create function private.save_admission(p_id uuid, p_school uuid, p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r public.admissions; v_minor boolean; v_id uuid;
begin
  if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text) > 10000 then raise exception 'BAD_DATA'; end if;
  begin r.birth_date := private.txt(p_data, 'birth_date')::date; r.slot_id := private.txt(p_data, 'slot_id')::uuid;
  exception when others then raise exception 'BAD_BIRTH_DATE'; end;
  r.full_name := private.txt(p_data, 'name'); r.gender := private.txt(p_data, 'gender');
  if r.full_name is null or r.gender is null or r.gender not in ('Femenino', 'Masculino') then raise exception 'STUDENT_DATA_REQUIRED'; end if;
  if r.birth_date is null or r.birth_date > (private.today() - interval '4 years')::date or r.birth_date < (private.today() - interval '100 years')::date
    then raise exception 'BAD_BIRTH_DATE'; end if;
  v_minor := private.is_minor(r.birth_date);
  if v_minor then
    r.guardian_name := private.txt(p_data, 'guardian_name'); r.guardian_relation := private.txt(p_data, 'guardian_relation');
    r.guardian_phone := private.txt(p_data, 'guardian_phone'); r.guardian_id := private.txt(p_data, 'guardian_id');
    if r.guardian_name is null or r.guardian_relation is null or r.guardian_phone is null or r.guardian_id is null then raise exception 'GUARDIAN_REQUIRED'; end if;
  end if;
  r.phone := coalesce(private.txt(p_data, 'phone'), r.guardian_phone);
  if r.phone is null then raise exception 'STUDENT_DATA_REQUIRED'; end if;
  r.email := lower(private.txt(p_data, 'email'));
  if r.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'BAD_EMAIL'; end if;
  r.subjects := private.txt_list(p_data, 'subjects', array['English', 'Tecnología']);
  if cardinality(r.subjects) = 0 then raise exception 'SUBJECT_REQUIRED'; end if;
  if r.slot_id is not null and not exists (select 1 from public.class_slots where id = r.slot_id and school_id = p_school) then raise exception 'BAD_DATA'; end if;
  r.religion := private.txt(p_data, 'religion');
  if r.religion is null or r.religion not in ('lds', 'other', 'none', 'private') then raise exception 'RELIGION_REQUIRED'; end if;
  r.congregation := case when r.religion = 'lds' then private.txt(p_data, 'congregation') end;
  if jsonb_typeof(p_data -> 'images_ok') is distinct from 'boolean' then raise exception 'IMAGES_REQUIRED'; end if;
  r.images_ok := (p_data ->> 'images_ok')::boolean;
  r.experience := coalesce(p_data ->> 'experience', '') = 'true';
  r.wants_test := r.experience and coalesce(p_data ->> 'wants_test', '') = 'true';

  if p_id is null then
    if coalesce(p_data ->> 'consent', '') <> 'true' then raise exception 'CONSENT_REQUIRED'; end if;
    insert into public.admissions (school_id, full_name, birth_date, gender, national_id, phone, email, address, emergency_contact, guardian_name, guardian_relation,
      guardian_phone, guardian_id, subjects, slot_id, experience, wants_test, returning_student, schooling, internet, devices, religion, congregation, images_ok, consent_at, consent_by)
    values (p_school, r.full_name, r.birth_date, r.gender, private.txt(p_data, 'national_id'), r.phone, r.email, private.txt(p_data, 'address', 300), private.txt(p_data, 'emergency_contact'),
      r.guardian_name, r.guardian_relation, r.guardian_phone, r.guardian_id, r.subjects, r.slot_id, r.experience, r.wants_test, coalesce(p_data ->> 'returning_student', '') = 'true',
      private.txt(p_data, 'schooling'), private.txt(p_data, 'internet'), private.txt_list(p_data, 'devices', array['Celular', 'Tableta', 'Laptop', 'Computadora']),
      r.religion, r.congregation, r.images_ok, now(), coalesce(r.guardian_name, r.full_name)) returning id into v_id;
  else
    update public.admissions set full_name = r.full_name, birth_date = r.birth_date, gender = r.gender, national_id = private.txt(p_data, 'national_id'), phone = r.phone, email = r.email,
      address = private.txt(p_data, 'address', 300), emergency_contact = private.txt(p_data, 'emergency_contact'), guardian_name = r.guardian_name, guardian_relation = r.guardian_relation,
      guardian_phone = r.guardian_phone, guardian_id = r.guardian_id, subjects = r.subjects, slot_id = r.slot_id, experience = r.experience, wants_test = r.wants_test,
      schooling = private.txt(p_data, 'schooling'), internet = private.txt(p_data, 'internet'),
      devices = private.txt_list(p_data, 'devices', array['Celular', 'Tableta', 'Laptop', 'Computadora']), religion = r.religion, congregation = r.congregation, images_ok = r.images_ok
    where id = p_id returning id into v_id;
  end if;
  return v_id;
end $$;

-- ---------- What a visitor can do ----------
create function public.admission_form() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'congregations', to_jsonb(s.congregations),
      'slots', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'days', to_jsonb(x.days), 'time', to_char(x.start_time, 'HH24:MI'),
                'end_time', to_char(x.end_time, 'HH24:MI')) order by x.position, x.name) from public.class_slots x where x.school_id = s.id), '[]'::jsonb)) order by s.code <> 'POP', s.name), '[]'::jsonb)
  from public.schools s where s.active and s.admissions_open $$;

-- Families often fill it in from the academy's own internet, so one place may send up to 30 a day.
create function public.send_admission(p_school uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare h jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb; v_code text; v_id uuid;
begin
  if not exists (select 1 from public.schools where id = p_school and active and admissions_open) then raise exception 'ADMISSION_CLOSED'; end if;
  perform pg_advisory_xact_lock(hashtext('admission_form'));
  update private.admission_hits set ip_code = null where ip_code is not null and created_at < now() - interval '2 days';
  select encode(sha256(convert_to(value || coalesce(h ->> 'cf-connecting-ip', h ->> 'x-real-ip', btrim(split_part(h ->> 'x-forwarded-for', ',', 1)), 'unknown'), 'UTF8')), 'hex')
    into v_code from private.form_secret;
  if (select count(*) from private.admission_hits where created_at > now() - interval '1 day') >= 150
     or (select count(*) from private.admission_hits where ip_code = v_code and created_at > now() - interval '1 day') >= 30 then raise exception 'FORM_BUSY'; end if;
  v_id := private.save_admission(null, p_school, p_data);
  insert into private.admission_hits (ip_code) values (v_code);
  perform private.log_admission(v_id, 'received', null, 'Formulario público');
end $$;

-- ---------- What the administration can do ----------
create function public.admission_form_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'open', admissions_open) order by code <> 'POP', name), '[]'::jsonb)
  from public.schools where active and private.is_school_admin(id) $$;

create function public.open_admission_form(p_school uuid, p_open boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_school_admin(p_school) is not true then raise exception 'NO_ACCESS'; end if;
  update public.schools set admissions_open = coalesce(p_open, false) where id = p_school;
end $$;

create function public.admissions() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.full_name, 'school', s.name, 'stage', a.stage, 'created_at', a.created_at, 'subjects', to_jsonb(a.subjects),
           'birth_date', a.birth_date, 'visit_at', a.visit_at, 'photo', t.photo_path, 'code', t.student_code) order by a.created_at desc), '[]'::jsonb)
  from public.admissions a join public.schools s on s.id = a.school_id left join public.students t on t.id = a.student_id;
$$;

create function public.admission_detail(p_id uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select to_jsonb(a) || jsonb_build_object('school', s.name, 'minor', private.is_minor(a.birth_date), 'slot', x.name, 'congregations', to_jsonb(s.congregations),
    'slots', coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'name', y.name, 'days', to_jsonb(y.days), 'time', to_char(y.start_time, 'HH24:MI'), 'end_time', to_char(y.end_time, 'HH24:MI'))
              order by y.position, y.name) from public.class_slots y where y.school_id = a.school_id), '[]'::jsonb),
    'student_code', t.student_code, 'photo', t.photo_path,
    'events', (select jsonb_agg(jsonb_build_object('kind', e.kind, 'detail', e.detail, 'by', e.actor_name, 'at', e.created_at) order by e.id desc) from public.admission_events e where e.admission_id = a.id))
  from public.admissions a join public.schools s on s.id = a.school_id left join public.class_slots x on x.id = a.slot_id left join public.students t on t.id = a.student_id
  where a.id = p_id;
$$;

-- The admission, if this person administers it, locked until the change is done.
create function private.my_admission(p_id uuid) returns public.admissions
language plpgsql security definer set search_path = '' as $$
declare a public.admissions;
begin
  select * into a from public.admissions where id = p_id for update;
  if a.id is null or not private.is_school_admin(a.school_id) then raise exception 'NO_ACCESS'; end if;
  return a;
end $$;

create function public.correct_admission(p_id uuid, p_data jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.admissions := private.my_admission(p_id);
begin
  if a.stage = 'accepted' then raise exception 'WRONG_STEP'; end if;
  perform private.save_admission(a.id, a.school_id, p_data);
  perform private.log_admission(a.id, 'corrected');
end $$;

--   invite {at, method} | test {result} | note {note} | wait {method} | decline {method, reason} | resume
create function public.move_admission(p_id uuid, p_step text, p_data jsonb default '{}') returns void
language plpgsql security definer set search_path = '' as $$
declare a public.admissions := private.my_admission(p_id); v_method text := private.txt(p_data, 'method'); v_open boolean := a.stage in ('new', 'visit');
begin
  if p_step in ('wait', 'decline') and v_method is null then raise exception 'METHOD_REQUIRED'; end if;
  if p_step = 'invite' and v_open then
    if private.txt(p_data, 'at') is null then raise exception 'DATE_REQUIRED'; end if;
    update public.admissions set stage = 'visit', visit_at = (p_data ->> 'at')::timestamptz where id = a.id;
    perform private.log_admission(a.id, 'invited', private.local_time((p_data ->> 'at')::timestamptz));
  elsif p_step = 'test' and v_open then
    if private.txt(p_data, 'result') is null then raise exception 'NOTE_REQUIRED'; end if;
    update public.admissions set test_result = private.txt(p_data, 'result') where id = a.id;
    perform private.log_admission(a.id, 'tested', private.txt(p_data, 'result'));
  elsif p_step = 'note' then
    if private.txt(p_data, 'note') is null then raise exception 'NOTE_REQUIRED'; end if;
    perform private.log_admission(a.id, 'note', private.txt(p_data, 'note', 2000));
  elsif p_step = 'wait' and v_open then
    update public.admissions set stage = 'waiting', stage_before = a.stage where id = a.id;
    perform private.log_admission(a.id, 'waiting', v_method);
  elsif p_step = 'decline' and v_open then
    if private.txt(p_data, 'reason') is null then raise exception 'REASON_REQUIRED'; end if;
    update public.admissions set stage = 'declined', stage_before = a.stage where id = a.id;
    perform private.log_admission(a.id, 'declined', v_method || '. ' || private.txt(p_data, 'reason', 2000));
  elsif p_step = 'resume' and a.stage in ('waiting', 'declined') then
    update public.admissions set stage = a.stage_before, stage_before = null where id = a.id;
    perform private.log_admission(a.id, 'resumed');
  else raise exception 'WRONG_STEP';
  end if;
end $$;

-- If someone in the school has the same name or cedula it saves nothing and returns "same". The screen asks, and calls again
-- with p_student (it is the same person) or p_confirm (it is someone else).
create function public.accept_admission(p_id uuid, p_student uuid default null, p_confirm boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.admissions := private.my_admission(p_id); v public.students; v_same jsonb; v_guardian uuid;
begin
  if a.stage not in ('new', 'visit') then raise exception 'WRONG_STEP'; end if;
  if p_student is null and not coalesce(p_confirm, false) then
    select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'birth_date', p.birth_date, 'active', s.status = 'active') order by s.student_code) into v_same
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

-- ---------- Same as before, plus the photo permission and the new notice ----------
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
      select jsonb_agg(jsonb_build_object('id', st.id, 'code', st.student_code, 'name', st.full_name, 'photo', st.photo_path, 'no_images', st.images_ok is false,
               'status', a.status, 'notes', a.notes) order by st.full_name, st.student_code)
      from public.enrollments e
      join public.students st on st.id = e.student_id
      left join public.attendance a on a.student_id = e.student_id and a.session_id = (select id from ses)
      where e.class_id = p_class and (e.status = 'active' or a.student_id is not null)), '[]'::jsonb));
$$;

create or replace function public.class_list(p_class uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path, 'no_images', s.images_ok is false) order by s.full_name, s.student_code)
      from public.enrollments e join public.students s on s.id = e.student_id where e.class_id = c.id and e.status = 'active'), '[]'::jsonb),
    'waiting', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path, 'no_images', s.images_ok is false,
        'busy', private.student_clash(s.id, c.id, c.slot_id)) order by w.created_at)
      from public.class_waitlist w join public.students s on s.id = w.student_id where w.class_id = c.id), '[]'::jsonb),
    'left', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path, 'no_images', s.images_ok is false, 'reason', e.status_reason, 'on', e.ended_on,
        'busy', private.student_clash(s.id, c.id, c.slot_id)) order by e.ended_on desc nulls last, s.full_name)
      from public.enrollments e join public.students s on s.id = e.student_id
      where e.class_id = c.id and e.status = 'withdrawn'), '[]'::jsonb))
  from public.classes c where c.id = p_class and private.is_school_admin(c.school_id);
$$;

create or replace function public.my_notices() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'is_reviewer', exists (select 1 from public.reviewers r where r.profile_id = auth.uid() and r.active),
    'reviews_pending', (select count(*) from public.job_applications a where a.stage = 'review' and private.reviews(a.id)),
    'applications_new', (select count(*) from public.job_applications a where a.stage = 'new' and private.is_school_admin(a.school_id)),
    'admissions_new', (select count(*) from public.admissions a where a.stage = 'new' and private.is_school_admin(a.school_id)),
    'opinions_ready', (select count(*) from public.job_applications a where a.stage = 'decision' and private.is_school_admin(a.school_id)));
$$;

-- ---------- Who may call what ----------
revoke execute on function private.log_admission(uuid, text, text, text), private.is_minor(date), private.txt_list(jsonb, text, text[]), private.save_admission(uuid, uuid, jsonb),
  private.my_admission(uuid) from public;
grant execute on function private.is_minor(date) to authenticated;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in
    ('admission_form', 'send_admission', 'admission_form_status', 'open_admission_form', 'admissions', 'admission_detail', 'correct_admission', 'move_admission', 'accept_admission') loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to %I', f, case when f::text like 'admission_form()' or f::text like 'send_admission(%' then 'anon' else 'authenticated' end);
  end loop;
end $$;

commit;
