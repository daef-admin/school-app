-- One more notice for the administration: job applications in process that still need a date for the first interview. Run once, after 0018_curriculum.sql.
-- It goes away by itself when the date is saved, or when the interview already has its note.
begin;
do $$ begin
  if to_regprocedure('public.curriculum_board()') is null then raise exception 'No se cambió nada. Primero ejecuta 0018_curriculum.sql'; end if;
end $$;

create or replace function public.my_notices() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'is_reviewer', exists (select 1 from public.reviewers r where r.profile_id = auth.uid() and r.active),
    'reviews_pending', (select count(*) from public.job_applications a where a.stage = 'review' and private.reviews(a.id)),
    'applications_new', (select count(*) from public.job_applications a where a.stage = 'new' and private.is_school_admin(a.school_id)),
    'admissions_new', (select count(*) from public.admissions a where a.stage = 'new' and private.is_school_admin(a.school_id)),
    'interviews_to_schedule', (select count(*) from public.job_applications a where a.stage = 'interview' and a.interview_at is null and a.interview_note is null and private.is_school_admin(a.school_id)),
    'opinions_ready', (select count(*) from public.job_applications a where a.stage = 'decision' and private.is_school_admin(a.school_id)));
$$;

revoke execute on function public.my_notices() from public, anon;
grant execute on function public.my_notices() to authenticated;
commit;
select 'Listo: avisos de entrevistas por coordinar' as resultado;
