-- The list of job applications says which ones are waiting for the administration, and why. Run once, after 0019_pending_interviews.sql.
-- The count in the menu and the list use the same rule, so they always agree.
begin;

-- new: nobody has looked at it | interview: it has no date yet | decision: the opinion is in | empty: nothing to do now
create or replace function private.application_pending(a public.job_applications) returns text
language sql immutable set search_path = '' as $$
  select case when a.stage = 'new' then 'new' when a.stage = 'interview' and a.interview_at is null and a.interview_note is null then 'interview' when a.stage = 'decision' then 'decision' end $$;
revoke execute on function private.application_pending(public.job_applications) from public;
grant execute on function private.application_pending(public.job_applications) to authenticated;   -- the list reads with the person's own permissions

create or replace function public.applications() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'name', a.full_name, 'position', a.position, 'school', s.name, 'stage', a.stage,
           'created_at', a.created_at, 'reviewer', r.name, 'photo', a.photo_path, 'pending', private.application_pending(a)) order by a.created_at desc), '[]'::jsonb)
  from public.job_applications a join public.schools s on s.id = a.school_id left join public.reviewers r on r.profile_id = a.reviewer_id;
$$;

create or replace function public.my_notices() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'is_reviewer', exists (select 1 from public.reviewers r where r.profile_id = auth.uid() and r.active),
    'reviews_pending', (select count(*) from public.job_applications a where a.stage = 'review' and private.reviews(a.id)),
    'applications_new', (select count(*) from public.job_applications a where private.application_pending(a) = 'new' and private.is_school_admin(a.school_id)),
    'admissions_new', (select count(*) from public.admissions a where a.stage = 'new' and private.is_school_admin(a.school_id)),
    'interviews_to_schedule', (select count(*) from public.job_applications a where private.application_pending(a) = 'interview' and private.is_school_admin(a.school_id)),
    'opinions_ready', (select count(*) from public.job_applications a where private.application_pending(a) = 'decision' and private.is_school_admin(a.school_id)));
$$;

revoke execute on function public.applications(), public.my_notices() from public, anon;
grant execute on function public.applications(), public.my_notices() to authenticated;
commit;
select 'Listo: la lista dice qué falta en cada solicitud' as resultado;
