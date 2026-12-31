-- Employees and job applications. Run once, after 0004_attendance_report.sql.
--
-- What this file enforces:
--   * Private employee data (cedula, phone, contract dates...) lives apart from public.staff,
--     because every teacher of a school can read public.staff.
--   * Job applications can only be read by that school's administration, and only change
--     through the functions below, which check who is asking and what step comes next.
--   * A DAEF interviewer sees only the applications referred to them, never the cedula,
--     address or the administration's reasons.
-- Not here yet: file storage and the public form (0006).
begin;

-- ---------- Small helpers ----------
create function private.txt(p jsonb, k text, max int default 200) returns text
language sql immutable set search_path = '' as $$ select nullif(btrim(left(p ->> k, max)), '') $$;

-- "  María  PEÑA " and "maria pena" count as the same name.
create function private.plain_name(p text) returns text
language sql immutable set search_path = '' as $$
  select translate(regexp_replace(lower(btrim(p)), '\s+', ' ', 'g'), 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunaeiouun') $$;

create function private.local_time(p timestamptz) returns text
language sql stable set search_path = '' as $$ select to_char(p at time zone 'America/Santo_Domingo', 'YYYY-MM-DD HH24:MI') $$;

-- ---------- Employees ----------
alter table public.staff add column teaches boolean not null default false;
update public.staff t set teaches = true
  where exists (select 1 from public.class_teachers ct where ct.staff_id = t.id)
     or exists (select 1 from public.classes c where c.lead_staff_id = t.id);

create type public.staff_access as enum ('none', 'teacher', 'school_admin');

create table public.staff_private (
  staff_id          uuid primary key,
  school_id         uuid not null,
  access            public.staff_access not null default 'none',  -- what their account may do once they have one
  work_email        text,
  contract_type     text,
  started_on        date,
  ended_on          date,
  end_reason        text,
  national_id       text,
  birth_date        date,                 -- age is worked out from this, never stored
  marital_status    text,
  phone             text,
  address           text,
  emergency_contact text,
  degree            text,
  institution       text,
  graduation_year   text,
  languages         text,
  certifications    text,
  jobs              jsonb not null default '[]',
  refs              jsonb not null default '[]',
  updated_at        timestamptz not null default now(),
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete cascade
);
create index on public.staff_private (school_id);
-- Every employee has a private file from the start.
create function private.new_staff() returns trigger
language plpgsql security definer set search_path = '' as $$
begin insert into public.staff_private (staff_id, school_id) values (new.id, new.school_id); return null; end $$;
revoke execute on function private.new_staff() from public;
create trigger new_staff after insert on public.staff for each row execute function private.new_staff();
insert into public.staff_private (staff_id, school_id, access)
  select t.id, t.school_id, coalesce(m.role::text, 'none')::public.staff_access
  from public.staff t left join public.memberships m on m.profile_id = t.profile_id and m.school_id = t.school_id and m.active;

create table public.staff_notes (
  id          bigint generated always as identity primary key,
  staff_id    uuid not null,
  school_id   uuid not null,
  note        text not null check (btrim(note) <> ''),
  author_id   uuid references public.profiles (id) on delete set null,
  author_name text not null,
  created_at  timestamptz not null default now(),
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete cascade
);
create index on public.staff_notes (staff_id);
create index on public.staff_notes (school_id);

-- ---------- Job applications ----------
-- People from DAEF who give the second interview. Being here gives access to nothing else.
create table public.reviewers (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  name       text not null check (btrim(name) <> ''),
  active     boolean not null default true
);

create type public.application_stage as enum
  ('new', 'interview', 'review', 'decision', 'hiring', 'hired', 'waiting', 'declined');

create table public.job_applications (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.schools (id),
  created_at        timestamptz not null default now(),
  stage             public.application_stage not null default 'new',
  stage_before      public.application_stage,          -- where to go back to from waiting or declined
  position          text not null,
  full_name         text not null,
  phone             text not null,
  email             text,
  national_id       text,
  birth_date        date,
  marital_status    text,
  address           text,
  emergency_contact text,
  degree            text,
  institution       text,
  graduation_year   text,
  languages         text,
  certifications    text,
  jobs              jsonb not null default '[]',
  refs              jsonb not null default '[]',
  photo_path        text,
  consent_at        timestamptz not null,
  interview_at      timestamptz,
  interview_note    text,
  reviewer_id       uuid references public.reviewers (profile_id) on delete set null,
  review_at         timestamptz,
  review_link       text check (review_link ~* '^https://'),
  recommends        boolean,
  liked             text,
  to_improve        text,
  reviewed_at       timestamptz,
  staff_id          uuid unique,
  unique (id, school_id),
  foreign key (staff_id, school_id) references public.staff (id, school_id)
);
create index on public.job_applications (school_id, stage);
create index on public.job_applications (reviewer_id);

create table public.application_events (
  id             bigint generated always as identity primary key,
  application_id uuid not null,
  school_id      uuid not null,
  kind           text not null,
  detail         text,
  actor_id       uuid references public.profiles (id) on delete set null,
  actor_name     text not null,
  created_at     timestamptz not null default now(),
  foreign key (application_id, school_id) references public.job_applications (id, school_id) on update cascade on delete cascade
);
create index on public.application_events (application_id);
create index on public.application_events (school_id);

-- Evidence files. They start with the application and stay with the person once hired.
create table public.hr_documents (
  id             uuid primary key default gen_random_uuid(),
  school_id      uuid not null references public.schools (id),
  application_id uuid,
  staff_id       uuid,
  kind           text not null check (kind in ('cv', 'degree', 'work', 'training', 'other')),
  file_name      text not null,
  file_path      text not null unique,
  verified_at    timestamptz,
  verified_by    uuid references public.profiles (id) on delete set null,
  created_at     timestamptz not null default now(),
  check (application_id is not null or staff_id is not null),
  foreign key (application_id, school_id) references public.job_applications (id, school_id) on update cascade on delete cascade,
  foreign key (staff_id, school_id) references public.staff (id, school_id) on delete cascade
);
create index on public.hr_documents (application_id);
create index on public.hr_documents (staff_id);
create index on public.hr_documents (school_id);

-- ---------- Access ----------
do $$
declare t text;
begin
  foreach t in array array['staff_private','staff_notes','reviewers','job_applications','application_events','hr_documents'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  foreach t in array array['staff_private','staff_notes','job_applications','application_events','hr_documents'] loop
    execute format('create policy read on public.%I for select to authenticated using (private.is_school_admin(school_id))', t);
  end loop;
  foreach t in array array['staff','staff_private','reviewers','job_applications','hr_documents'] loop
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;
create trigger touch before update on public.staff_private for each row execute function private.touch();
grant insert, update on public.staff_private to authenticated;
create policy add  on public.staff_private for insert to authenticated with check (private.is_school_admin(school_id));
create policy edit on public.staff_private for update to authenticated using (private.is_school_admin(school_id)) with check (private.is_school_admin(school_id));
-- Any school administrator needs the names to refer someone; only DAEF adds interviewers.
grant insert, update, delete on public.reviewers to authenticated;
create policy read on public.reviewers for select to authenticated using (profile_id = auth.uid() or private.is_org_admin()
  or exists (select 1 from public.memberships m where m.profile_id = auth.uid() and m.role = 'school_admin' and m.active));
create policy manage on public.reviewers for all to authenticated using (private.is_org_admin()) with check (private.is_org_admin());

create function private.my_name() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select t.full_name from public.staff t where t.profile_id = auth.uid() and t.active order by t.staff_code limit 1),
    (select r.name from public.reviewers r where r.profile_id = auth.uid()),
    (select coalesce(p.full_name, p.email) from public.profiles p where p.id = auth.uid()), 'Sistema') $$;

-- ---------- Employees: what the screen uses ----------
create function public.staff_directory() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'code', t.staff_code, 'name', t.full_name, 'job', t.job_title,
           'school', s.name, 'school_id', s.id, 'active', t.active, 'teaches', t.teaches, 'access', p.access,
           'has_account', t.profile_id is not null, 'ended_on', p.ended_on,
           'classes', (select count(*) from public.class_teachers ct join public.classes c on c.id = ct.class_id
                       where ct.staff_id = t.id and c.status in ('planned', 'active')))
           order by s.name, t.full_name, t.staff_code), '[]'::jsonb)
  from public.staff t join public.schools s on s.id = t.school_id left join public.staff_private p on p.staff_id = t.id
  where private.is_school_admin(t.school_id);
$$;

create function public.staff_profile(p_staff uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select to_jsonb(p) - 'updated_at' || jsonb_build_object('id', t.id, 'code', t.staff_code, 'name', t.full_name, 'job', t.job_title,
           'school', s.name, 'active', t.active, 'teaches', t.teaches, 'has_account', t.profile_id is not null, 'photo_path', t.photo_path,
           'notes', coalesce((select jsonb_agg(jsonb_build_object('note', n.note, 'by', n.author_name, 'at', n.created_at) order by n.id desc)
                              from public.staff_notes n where n.staff_id = t.id), '[]'::jsonb),
           'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'name', d.file_name, 'path', d.file_path,
                              'verified', d.verified_at is not null) order by d.created_at) from public.hr_documents d where d.staff_id = t.id), '[]'::jsonb))
  from public.staff t join public.schools s on s.id = t.school_id join public.staff_private p on p.staff_id = t.id
  where t.id = p_staff;
$$;

-- People with the same name in the schools this person administers.
create function private.same_name(p_name text, p_except uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_agg(jsonb_build_object('code', t.staff_code, 'name', t.full_name) order by t.staff_code)
  from public.staff t where private.plain_name(t.full_name) = private.plain_name(p_name)
    and t.id is distinct from p_except and private.is_school_admin(t.school_id) $$;

-- Adds (p_staff empty) or edits. With a repeated name it saves nothing and returns "same_name";
-- the screen shows it and calls again with p_confirm.
create function public.save_staff(p_staff uuid, p_data jsonb, p_confirm boolean default false) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare v public.staff; v_school uuid; v_access public.staff_access; v_twins jsonb; v_new boolean := p_staff is null;
begin
  if v_new then v_school := (p_data ->> 'school_id')::uuid;
  else
    select * into v from public.staff where id = p_staff;
    v_school := v.school_id;
  end if;
  if v_school is null or not private.is_school_admin(v_school) then raise exception 'NO_ACCESS'; end if;
  if private.txt(p_data, 'name') is null or private.txt(p_data, 'job') is null then raise exception 'NAME_AND_JOB_REQUIRED'; end if;
  v_access := case when v_new or v.active then coalesce(p_data ->> 'access', 'none') else 'none' end::public.staff_access;
  if v_access <> 'none' and private.txt(p_data, 'work_email') is null then raise exception 'EMAIL_REQUIRED'; end if;
  if v.profile_id = auth.uid() and v_access <> 'school_admin' and not private.is_org_admin() then raise exception 'OWN_ACCESS'; end if;
  if not coalesce(p_confirm, false) and (v_new or private.plain_name(v.full_name) <> private.plain_name(p_data ->> 'name')) then
    v_twins := private.same_name(p_data ->> 'name', p_staff);
    if v_twins is not null then return jsonb_build_object('same_name', v_twins); end if;
  end if;

  if v_new then
    insert into public.staff (school_id, full_name, job_title, teaches)
    values (v_school, private.txt(p_data, 'name'), private.txt(p_data, 'job'), coalesce((p_data ->> 'teaches')::boolean, false)) returning * into v;
  else
    update public.staff set full_name = private.txt(p_data, 'name'), job_title = private.txt(p_data, 'job'),
      teaches = coalesce((p_data ->> 'teaches')::boolean, false) where id = v.id;
  end if;
  update public.staff_private set access = v_access, work_email = lower(private.txt(p_data, 'work_email')),
    contract_type = private.txt(p_data, 'contract_type'), started_on = private.txt(p_data, 'started_on')::date,
    national_id = private.txt(p_data, 'national_id'), birth_date = private.txt(p_data, 'birth_date')::date,
    marital_status = private.txt(p_data, 'marital_status'), phone = private.txt(p_data, 'phone'), address = private.txt(p_data, 'address', 300),
    emergency_contact = private.txt(p_data, 'emergency_contact'), degree = private.txt(p_data, 'degree'),
    institution = private.txt(p_data, 'institution'), graduation_year = private.txt(p_data, 'graduation_year'),
    languages = private.txt(p_data, 'languages'), certifications = private.txt(p_data, 'certifications', 500)
  where staff_id = v.id;
  -- An account that already exists follows the new permission at once.
  if v.profile_id is not null and v.active then
    if v_access = 'none' then update public.memberships set active = false where profile_id = v.profile_id and school_id = v_school;
    else insert into public.memberships (profile_id, school_id, role) values (v.profile_id, v_school, v_access::text::public.school_role)
      on conflict (profile_id, school_id) do update set role = excluded.role, active = true;
    end if;
  end if;
  return jsonb_build_object('id', v.id, 'code', v.staff_code);
end $$;

-- Leaving never erases anything. The account stops working at once.
create function public.end_staff(p_staff uuid, p_last_day date, p_reason text) returns void
language plpgsql security invoker set search_path = '' as $$
declare v public.staff;
begin
  select * into v from public.staff where id = p_staff;
  if v.id is null or not private.is_school_admin(v.school_id) then raise exception 'NO_ACCESS'; end if;
  if v.profile_id = auth.uid() then raise exception 'OWN_ACCESS'; end if;
  if p_last_day is null or nullif(btrim(p_reason), '') is null then raise exception 'REASON_REQUIRED'; end if;
  update public.staff set active = false where id = v.id;
  update public.staff_private set ended_on = p_last_day, end_reason = btrim(p_reason), access = 'none' where staff_id = v.id;
  update public.memberships set active = false where profile_id = v.profile_id and school_id = v.school_id;
end $$;

-- Comes back with the same code. Access has to be given again on purpose.
create function public.restore_staff(p_staff uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare v public.staff;
begin
  select * into v from public.staff where id = p_staff;
  if v.id is null or not private.is_school_admin(v.school_id) then raise exception 'NO_ACCESS'; end if;
  update public.staff set active = true where id = v.id;
  update public.staff_private set ended_on = null, end_reason = null where staff_id = v.id;
end $$;

create function public.add_staff_note(p_staff uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_school uuid;
begin
  select school_id into v_school from public.staff where id = p_staff;
  if v_school is null or not private.is_school_admin(v_school) then raise exception 'NO_ACCESS'; end if;
  if nullif(btrim(p_note), '') is null then raise exception 'NOTE_REQUIRED'; end if;
  insert into public.staff_notes (staff_id, school_id, note, author_id, author_name)
  values (p_staff, v_school, btrim(left(p_note, 2000)), auth.uid(), private.my_name());
end $$;

-- Joins an employee to the account created for their work email, with the permission in their file.
create function public.link_staff_account(p_staff uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v public.staff; p public.staff_private; v_profile uuid;
begin
  select * into v from public.staff where id = p_staff and active;
  if v.id is null or not private.is_school_admin(v.school_id) then raise exception 'NO_ACCESS'; end if;
  select * into p from public.staff_private where staff_id = v.id;
  if p.access = 'none' or p.work_email is null then raise exception 'EMAIL_REQUIRED'; end if;
  if v.profile_id is not null then raise exception 'ALREADY_LINKED'; end if;
  select id into v_profile from public.profiles where lower(email) = p.work_email;
  if v_profile is null then raise exception 'NO_ACCOUNT_YET'; end if;
  if exists (select 1 from public.staff where profile_id = v_profile and school_id = v.school_id)
     or exists (select 1 from public.memberships where profile_id = v_profile and school_id = v.school_id) then raise exception 'ALREADY_LINKED'; end if;
  update public.staff set profile_id = v_profile where id = v.id;
  insert into public.memberships (profile_id, school_id, role) values (v_profile, v.school_id, p.access::text::public.school_role);
end $$;

-- ---------- Applications: administration ----------
create function private.log_application(p_app uuid, p_kind text, p_detail text default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.application_events (application_id, school_id, kind, detail, actor_id, actor_name)
  select a.id, a.school_id, p_kind, p_detail, auth.uid(), private.my_name() from public.job_applications a where a.id = p_app $$;

-- One door for every application: today the administration, later the public form (0006).
create function private.insert_application(p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.schools where id = (p_data ->> 'school_id')::uuid and active) then raise exception 'SCHOOL_REQUIRED'; end if;
  if private.txt(p_data, 'name') is null or private.txt(p_data, 'position') is null or private.txt(p_data, 'phone') is null
    then raise exception 'NAME_POSITION_PHONE_REQUIRED'; end if;
  if (p_data ->> 'consent')::boolean is not true then raise exception 'CONSENT_REQUIRED'; end if;
  if length(p_data::text) > 20000 or jsonb_typeof(coalesce(p_data -> 'jobs', '[]')) <> 'array' or jsonb_typeof(coalesce(p_data -> 'refs', '[]')) <> 'array'
    then raise exception 'BAD_DATA'; end if;
  insert into public.job_applications (school_id, position, full_name, phone, email, national_id, birth_date, marital_status, address,
    emergency_contact, degree, institution, graduation_year, languages, certifications, jobs, refs, consent_at)
  values ((p_data ->> 'school_id')::uuid, private.txt(p_data, 'position'), private.txt(p_data, 'name'), private.txt(p_data, 'phone'),
    lower(private.txt(p_data, 'email')), private.txt(p_data, 'national_id'), private.txt(p_data, 'birth_date')::date, private.txt(p_data, 'marital_status'),
    private.txt(p_data, 'address', 300), private.txt(p_data, 'emergency_contact'), private.txt(p_data, 'degree'), private.txt(p_data, 'institution'),
    private.txt(p_data, 'graduation_year'), private.txt(p_data, 'languages'), private.txt(p_data, 'certifications', 500),
    coalesce(p_data -> 'jobs', '[]'), coalesce(p_data -> 'refs', '[]'), now()) returning id into v_id;
  perform private.log_application(v_id, 'received');
  return v_id;
end $$;

create function public.register_application(p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(private.is_school_admin((p_data ->> 'school_id')::uuid), false) is not true then raise exception 'NO_ACCESS'; end if;
  return private.insert_application(p_data);
end $$;

create function public.applications() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.full_name, 'position', a.position, 'school', s.name, 'stage', a.stage,
           'created_at', a.created_at, 'reviewer', r.name) order by a.created_at desc), '[]'::jsonb)
  from public.job_applications a join public.schools s on s.id = a.school_id left join public.reviewers r on r.profile_id = a.reviewer_id;
$$;

create function public.application_detail(p_app uuid) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select to_jsonb(a) || jsonb_build_object('school', s.name, 'reviewer', r.name, 'staff_code', t.staff_code,
    'events', (select jsonb_agg(jsonb_build_object('kind', e.kind, 'detail', e.detail, 'by', e.actor_name, 'at', e.created_at) order by e.id desc)
               from public.application_events e where e.application_id = a.id),
    'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'name', d.file_name, 'path', d.file_path,
               'verified', d.verified_at is not null) order by d.created_at) from public.hr_documents d where d.application_id = a.id), '[]'::jsonb))
  from public.job_applications a join public.schools s on s.id = a.school_id
  left join public.reviewers r on r.profile_id = a.reviewer_id left join public.staff t on t.id = a.staff_id
  where a.id = p_app;
$$;

-- Every step the administration takes, except hiring. The order is checked here, not only on the screen.
--   start | schedule {at} | refer {note, reviewer} | reassign {reviewer} | accept {method} | wait {method} | decline {method, reason} | resume
create function public.move_application(p_app uuid, p_step text, p_data jsonb default '{}') returns void
language plpgsql security definer set search_path = '' as $$
declare a public.job_applications; v_reviewer public.reviewers; v_method text := private.txt(p_data, 'method');
        v_open public.application_stage[] := array['new', 'interview', 'review', 'decision', 'hiring'];
begin
  select * into a from public.job_applications where id = p_app for update;
  if a.id is null or not private.is_school_admin(a.school_id) then raise exception 'NO_ACCESS'; end if;
  if p_step in ('refer', 'reassign') then
    select * into v_reviewer from public.reviewers where profile_id = (p_data ->> 'reviewer')::uuid and active;
    if v_reviewer.profile_id is null then raise exception 'REVIEWER_REQUIRED'; end if;
  end if;
  if p_step in ('accept', 'wait', 'decline') and v_method is null then raise exception 'METHOD_REQUIRED'; end if;

  if p_step = 'start' and a.stage = 'new' then
    update public.job_applications set stage = 'interview' where id = a.id;
    perform private.log_application(a.id, 'started');
  elsif p_step = 'schedule' and a.stage = 'interview' then
    if p_data ->> 'at' is null then raise exception 'DATE_REQUIRED'; end if;
    update public.job_applications set interview_at = (p_data ->> 'at')::timestamptz where id = a.id;
    perform private.log_application(a.id, 'interview_scheduled', private.local_time((p_data ->> 'at')::timestamptz));
  elsif p_step = 'refer' and a.stage = 'interview' then
    if private.txt(p_data, 'note') is null then raise exception 'NOTE_REQUIRED'; end if;
    update public.job_applications set stage = 'review', reviewer_id = v_reviewer.profile_id, interview_note = private.txt(p_data, 'note', 2000),
      review_at = null, review_link = null, recommends = null, liked = null, to_improve = null, reviewed_at = null where id = a.id;
    perform private.log_application(a.id, 'interviewed', private.txt(p_data, 'note', 2000));
    perform private.log_application(a.id, 'referred', v_reviewer.name);
  elsif p_step = 'reassign' and a.stage = 'review' then
    update public.job_applications set reviewer_id = v_reviewer.profile_id, review_at = null, review_link = null where id = a.id;
    perform private.log_application(a.id, 'referred', v_reviewer.name);
  elsif p_step = 'accept' and a.stage = 'decision' then
    update public.job_applications set stage = 'hiring' where id = a.id;
    perform private.log_application(a.id, 'accepted', v_method);
  elsif p_step = 'wait' and a.stage = any (v_open) then
    update public.job_applications set stage = 'waiting', stage_before = a.stage where id = a.id;
    perform private.log_application(a.id, 'waiting', v_method);
  elsif p_step = 'decline' and a.stage = any (v_open) then
    if private.txt(p_data, 'reason') is null then raise exception 'REASON_REQUIRED'; end if;
    update public.job_applications set stage = 'declined', stage_before = a.stage where id = a.id;
    perform private.log_application(a.id, 'declined', v_method || '. ' || private.txt(p_data, 'reason', 2000));
  elsif p_step = 'resume' and a.stage in ('waiting', 'declined') then
    update public.job_applications set stage = a.stage_before, stage_before = null where id = a.id;
    perform private.log_application(a.id, 'resumed');
  else
    raise exception 'WRONG_STEP';
  end if;
end $$;

create function public.verify_document(p_doc uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.hr_documents set verified_at = case when p_ok then now() end, verified_by = case when p_ok then auth.uid() end
  where id = p_doc and private.is_school_admin(school_id);
  if not found then raise exception 'NO_ACCESS'; end if;
end $$;

-- Turns an accepted application into an employee. Data, photo and evidence come along by themselves.
-- The chosen school may differ from the one applied to, if this person administers both.
create function public.hire_application(p_app uuid, p_data jsonb, p_confirm boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a public.job_applications; v_res jsonb; v_staff uuid; v_school uuid;
begin
  select * into a from public.job_applications where id = p_app for update;
  if a.id is null or not private.is_school_admin(a.school_id) then raise exception 'NO_ACCESS'; end if;
  if a.stage <> 'hiring' then raise exception 'WRONG_STEP'; end if;
  if private.txt(p_data, 'started_on') is null then raise exception 'DATE_REQUIRED'; end if;
  v_school := coalesce((p_data ->> 'school_id')::uuid, a.school_id);
  v_res := public.save_staff(null, jsonb_build_object('school_id', v_school, 'name', a.full_name, 'job', p_data ->> 'job',
    'teaches', p_data ->> 'teaches', 'access', coalesce(p_data ->> 'access', 'none'), 'work_email', p_data ->> 'work_email',
    'contract_type', p_data ->> 'contract_type', 'started_on', p_data ->> 'started_on', 'national_id', a.national_id, 'birth_date', a.birth_date,
    'marital_status', a.marital_status, 'phone', a.phone, 'address', a.address, 'emergency_contact', a.emergency_contact, 'degree', a.degree,
    'institution', a.institution, 'graduation_year', a.graduation_year, 'languages', a.languages, 'certifications', a.certifications), p_confirm);
  if v_res ? 'same_name' then return v_res; end if;
  v_staff := (v_res ->> 'id')::uuid;
  update public.staff set photo_path = a.photo_path where id = v_staff;
  update public.staff_private set jobs = a.jobs, refs = a.refs where staff_id = v_staff;
  -- An application, its files and its employee always belong to the same school (its history and files follow along).
  update public.job_applications set school_id = v_school where id = a.id;
  update public.hr_documents set staff_id = v_staff where application_id = a.id;
  update public.job_applications set stage = 'hired', staff_id = v_staff where id = a.id;
  perform private.log_application(a.id, 'hired', v_res ->> 'code');
  return v_res;
end $$;

-- ---------- Applications: DAEF interviewers ----------
create function private.reviews(p_app uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.job_applications a join public.reviewers r on r.profile_id = a.reviewer_id and r.active
    where a.id = p_app and a.reviewer_id = auth.uid() and (a.stage = 'review' or a.reviewed_at is not null)) $$;

-- Only what is needed for the interview: no cedula, birth date, address, or administration reasons.
create function public.my_reviews() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.full_name, 'position', a.position, 'school', s.name,
           'pending', a.reviewed_at is null, 'phone', a.phone, 'email', a.email, 'photo_path', a.photo_path, 'admin_note', a.interview_note,
           'degree', a.degree, 'institution', a.institution, 'graduation_year', a.graduation_year, 'languages', a.languages,
           'certifications', a.certifications, 'jobs', a.jobs, 'refs', a.refs, 'review_at', a.review_at, 'review_link', a.review_link,
           'recommends', a.recommends, 'liked', a.liked, 'to_improve', a.to_improve,
           'documents', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'name', d.file_name, 'path', d.file_path) order by d.created_at)
                                  from public.hr_documents d where d.application_id = a.id), '[]'::jsonb))
           order by a.reviewed_at desc nulls first, a.created_at), '[]'::jsonb)
  from public.job_applications a join public.schools s on s.id = a.school_id
  where private.reviews(a.id);
$$;

create function public.schedule_review(p_app uuid, p_at timestamptz, p_link text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.reviews(p_app) then raise exception 'NO_ACCESS'; end if;
  if p_at is null then raise exception 'DATE_REQUIRED'; end if;
  if nullif(btrim(p_link), '') !~* '^https://' then raise exception 'BAD_LINK'; end if;
  update public.job_applications set review_at = p_at, review_link = nullif(btrim(p_link), '') where id = p_app and stage = 'review';
  if not found then raise exception 'WRONG_STEP'; end if;
  perform private.log_application(p_app, 'review_scheduled', private.local_time(p_at));
end $$;

create function public.send_review(p_app uuid, p_recommends boolean, p_liked text, p_to_improve text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_liked text := nullif(btrim(left(p_liked, 2000)), ''); v_improve text := nullif(btrim(left(p_to_improve, 2000)), '');
begin
  if not private.reviews(p_app) then raise exception 'NO_ACCESS'; end if;
  if p_recommends is null or (v_liked is null and v_improve is null) then raise exception 'OPINION_REQUIRED'; end if;
  update public.job_applications set stage = 'decision', recommends = p_recommends, liked = v_liked, to_improve = v_improve, reviewed_at = now()
  where id = p_app and stage = 'review';
  if not found then raise exception 'WRONG_STEP'; end if;
  perform private.log_application(p_app, case when p_recommends then 'recommended' else 'not_recommended' end, concat_ws(' / ', v_liked, v_improve));
end $$;

-- The golden notices: how many things are waiting for this person.
create function public.my_notices() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'is_reviewer', exists (select 1 from public.reviewers r where r.profile_id = auth.uid() and r.active),
    'reviews_pending', (select count(*) from public.job_applications a where a.stage = 'review' and private.reviews(a.id)),
    'applications_new', (select count(*) from public.job_applications a where a.stage = 'new' and private.is_school_admin(a.school_id)),
    'opinions_ready', (select count(*) from public.job_applications a where a.stage = 'decision' and private.is_school_admin(a.school_id)));
$$;

-- ---------- Who may call what ----------
revoke execute on function private.txt(jsonb, text, int), private.plain_name(text), private.my_name(), private.same_name(text, uuid),
  private.log_application(uuid, text, text), private.insert_application(jsonb), private.reviews(uuid), private.local_time(timestamptz) from public;
grant execute on function private.txt(jsonb, text, int), private.plain_name(text), private.same_name(text, uuid) to authenticated;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in
    ('staff_directory','staff_profile','save_staff','end_staff','restore_staff','add_staff_note','link_staff_account','register_application','applications',
     'application_detail','move_application','verify_document','hire_application','my_reviews','schedule_review','send_review','my_notices') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;
