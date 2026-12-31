-- Public job application form. Run once, after 0008_photos.sql.
--
-- What this file enforces:
--   * Each school's form starts CLOSED. Only that school's administration opens or closes it.
--   * A visitor without an account can only send: never read, change or delete anything, not even their own.
--   * Files go to a private bucket, only with a one-hour permit given for one application, and with limits
--     on type, size and number. Only that school's administration and the chosen interviewer can open them.
--   * Limits per connection and per day stop someone from flooding the school with false applications.
begin;

alter table public.schools add column applications_open boolean not null default false;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('applications', 'applications', false, 4194304, array['application/pdf', 'image/jpeg']);

-- One permit per application sent. The address is kept as a secret code, and only for two days.
create table private.application_tickets (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references public.schools (id),
  ip_code    text,
  created_at timestamptz not null default now(),
  used_at    timestamptz
);
create index on private.application_tickets (created_at);
create table private.form_secret (one boolean primary key default true check (one), value text not null);
insert into private.form_secret (value) values (gen_random_uuid()::text || gen_random_uuid()::text);
alter table private.application_tickets enable row level security;
alter table private.form_secret enable row level security;

-- ---------- What a visitor can do ----------
-- The schools that are receiving applications today. Empty = the form is closed.
create function public.job_form() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by code <> 'POP', name), '[]'::jsonb)
  from public.schools where active and applications_open $$;

create function public.start_job_application(p_school uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare h jsonb := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb; v_ip text; v_code text; v_id uuid;
begin
  if not exists (select 1 from public.schools where id = p_school and active and applications_open) then raise exception 'FORM_CLOSED'; end if;
  perform pg_advisory_xact_lock(hashtext('job_form'));
  update private.application_tickets set ip_code = null where ip_code is not null and created_at < now() - interval '2 days';
  v_ip := coalesce(h ->> 'cf-connecting-ip', h ->> 'x-real-ip', btrim(split_part(h ->> 'x-forwarded-for', ',', 1)), 'unknown');
  select encode(sha256(convert_to(value || v_ip, 'UTF8')), 'hex') into v_code from private.form_secret;
  if (select count(*) from private.application_tickets where created_at > now() - interval '1 day') >= 60
     or (select count(*) from private.application_tickets where ip_code = v_code and created_at > now() - interval '1 day') >= 6
    then raise exception 'FORM_BUSY'; end if;
  insert into private.application_tickets (school_id, ip_code) values (p_school, v_code) returning id into v_id;
  return v_id;
end $$;

create function private.application_file_ok(p_name text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(p_name ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/(photo/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.jpg|(cv|degree|work|training|other)/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(pdf|jpg))$', false) $$;

-- At most 7 files per permit (the photo and 6 documents), and 600 MB in all.
create function private.can_send_file(p_name text) returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare t private.application_tickets;
begin
  if not private.application_file_ok(p_name) then return false; end if;
  select * into t from private.application_tickets where id = split_part(p_name, '/', 1)::uuid for update;
  return t.id is not null and t.used_at is null and t.created_at > now() - interval '1 hour'
    and (select applications_open from public.schools where id = t.school_id)
    and (select count(*) from storage.objects where bucket_id = 'applications' and name like t.id || '/%') < 7
    and (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'applications') < 629145600;
end $$;

-- Keeps only the known text fields of each row, at most six rows.
create function private.clean_rows(p jsonb, p_keys text[]) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(r.j order by r.n) filter (where r.j <> '{}'::jsonb), '[]'::jsonb) from (
    select e.n, coalesce((select jsonb_object_agg(k, private.txt(e.x, k, 500)) from unnest(p_keys) k where private.txt(e.x, k, 500) is not null), '{}'::jsonb) as j
    from jsonb_array_elements(case when jsonb_typeof(p) = 'array' then p else '[]'::jsonb end) with ordinality e(x, n)
    where jsonb_typeof(e.x) = 'object' and e.n <= 6) r $$;

-- p_files: [{"kind": "cv", "name": "Mi hoja de vida.pdf", "path": "..."}]. All of it is saved, or nothing.
create function public.send_job_application(p_ticket uuid, p_data jsonb, p_files jsonb default '[]', p_photo text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare t private.application_tickets; v_app uuid; f jsonb; v_path text;
begin
  select * into t from private.application_tickets where id = p_ticket for update;
  if t.id is null or t.used_at is not null or t.created_at < now() - interval '1 hour' then raise exception 'FORM_EXPIRED'; end if;
  if not (select applications_open from public.schools where id = t.school_id) then raise exception 'FORM_CLOSED'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' or length(p_data::text) > 20000 or jsonb_typeof(p_files) is distinct from 'array' then raise exception 'BAD_DATA'; end if;
  if jsonb_array_length(p_files) > 6 then raise exception 'BAD_FILE'; end if;
  if private.txt(p_data, 'email') is null or private.txt(p_data, 'email') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'BAD_EMAIL'; end if;
  v_app := private.insert_application(p_data || jsonb_build_object('school_id', t.school_id,
    'jobs', private.clean_rows(p_data -> 'jobs', array['company', 'role', 'period', 'duties']),
    'refs', private.clean_rows(p_data -> 'refs', array['name', 'relation', 'phone'])));
  update public.application_events set actor_name = 'Formulario público', actor_id = null where application_id = v_app;
  if p_photo is not null then
    if not private.application_file_ok(p_photo) or p_photo not like t.id || '/photo/%'
       or not exists (select 1 from storage.objects where bucket_id = 'applications' and name = p_photo) then raise exception 'BAD_FILE'; end if;
    update public.job_applications set photo_path = p_photo where id = v_app;
  end if;
  for f in select * from jsonb_array_elements(p_files) loop
    v_path := f ->> 'path';
    if not private.application_file_ok(v_path) or split_part(v_path, '/', 1) <> t.id::text or split_part(v_path, '/', 2) is distinct from f ->> 'kind'
       or f ->> 'kind' = 'photo' or not exists (select 1 from storage.objects where bucket_id = 'applications' and name = v_path) then raise exception 'BAD_FILE'; end if;
    insert into public.hr_documents (school_id, application_id, kind, file_name, file_path)
    values (t.school_id, v_app, f ->> 'kind', coalesce(private.txt(f, 'name', 120), 'Documento'), v_path);
  end loop;
  update private.application_tickets set used_at = now() where id = t.id;
end $$;

-- ---------- What the administration can do ----------
create function public.job_form_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'open', applications_open) order by code <> 'POP', name), '[]'::jsonb)
  from public.schools where active and private.is_school_admin(id) $$;

create function public.open_job_form(p_school uuid, p_open boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_school_admin(p_school) is not true then raise exception 'NO_ACCESS'; end if;
  update public.schools set applications_open = coalesce(p_open, false) where id = p_school;
end $$;

create function private.application_file_used(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.hr_documents where file_path = p_name) or exists (select 1 from public.job_applications where photo_path = p_name) $$;

-- Files from someone who never finished sending. The administration's screen deletes them after two hours.
create function private.abandoned_file(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.application_file_ok(p_name) then return false; end if;
  return exists (select 1 from private.application_tickets t where t.id = split_part(p_name, '/', 1)::uuid
      and t.created_at < now() - interval '2 hours' and private.is_school_admin(t.school_id)) and not private.application_file_used(p_name);
end $$;

create function private.can_see_file(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.hr_documents d where d.file_path = p_name
           and (private.is_school_admin(d.school_id) or (d.application_id is not null and private.reviews(d.application_id))))
      or exists (select 1 from public.job_applications a where a.photo_path = p_name and (private.is_school_admin(a.school_id) or private.reviews(a.id)))
      or private.abandoned_file(p_name) $$;

create function public.abandoned_files() returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(x.name), '{}') from (
    select o.name from storage.objects o where o.bucket_id = 'applications' and private.abandoned_file(o.name) limit 100) x $$;

create policy applications_send   on storage.objects for insert to anon with check (bucket_id = 'applications' and private.can_send_file(name));
create policy applications_read   on storage.objects for select to authenticated using (bucket_id = 'applications' and private.can_see_file(name));
create policy applications_remove on storage.objects for delete to authenticated using (bucket_id = 'applications' and private.abandoned_file(name));

-- The list, now with the photo.
create or replace function public.applications() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.full_name, 'position', a.position, 'school', s.name, 'stage', a.stage,
           'created_at', a.created_at, 'reviewer', r.name, 'photo', a.photo_path) order by a.created_at desc), '[]'::jsonb)
  from public.job_applications a join public.schools s on s.id = a.school_id left join public.reviewers r on r.profile_id = a.reviewer_id;
$$;

-- Same as 0005, but the photo is copied by the screen: an employee's photo lives in its own storage (0008).
create or replace function public.hire_application(p_app uuid, p_data jsonb, p_confirm boolean default false) returns jsonb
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
  update public.staff_private set jobs = a.jobs, refs = a.refs where staff_id = v_staff;
  -- An application, its files and its employee always belong to the same school (its history and files follow along).
  update public.job_applications set school_id = v_school where id = a.id;
  update public.hr_documents set staff_id = v_staff where application_id = a.id;
  update public.job_applications set stage = 'hired', staff_id = v_staff where id = a.id;
  perform private.log_application(a.id, 'hired', v_res ->> 'code');
  return v_res;
end $$;

-- ---------- Who may call what ----------
revoke execute on function private.application_file_ok(text), private.can_send_file(text), private.clean_rows(jsonb, text[]), private.application_file_used(text),
  private.abandoned_file(text), private.can_see_file(text) from public;
grant execute on function private.can_see_file(text), private.abandoned_file(text) to authenticated;
-- A visitor reaches this schema for one thing: the check that runs when a file arrives.
grant usage on schema private to anon;
grant execute on function private.can_send_file(text) to anon;
revoke execute on function public.job_form(), public.start_job_application(uuid), public.send_job_application(uuid, jsonb, jsonb, text),
  public.job_form_status(), public.open_job_form(uuid, boolean), public.abandoned_files() from public, anon, authenticated;
grant execute on function public.job_form(), public.start_job_application(uuid), public.send_job_application(uuid, jsonb, jsonb, text) to anon;
grant execute on function public.job_form_status(), public.open_job_form(uuid, boolean), public.abandoned_files() to authenticated;

commit;
