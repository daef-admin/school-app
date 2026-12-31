-- Lets the administration save the first interview's note without referring the person yet.
-- Run once, after 0005_staff_and_applications.sql.
begin;

create function public.save_interview_note(p_app uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.job_applications; v_note text := nullif(btrim(left(p_note, 2000)), '');
begin
  select * into a from public.job_applications where id = p_app for update;
  if a.id is null or not private.is_school_admin(a.school_id) then raise exception 'NO_ACCESS'; end if;
  if a.stage <> 'interview' then raise exception 'WRONG_STEP'; end if;
  if v_note is null then raise exception 'NOTE_REQUIRED'; end if;
  update public.job_applications set interview_note = v_note where id = a.id;
  perform private.log_application(a.id, 'note_saved', v_note);
end $$;

revoke execute on function public.save_interview_note(uuid, text) from public, anon;
grant execute on function public.save_interview_note(uuid, text) to authenticated;

commit;
