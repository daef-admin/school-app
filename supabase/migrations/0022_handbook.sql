-- Handbook: each person's own check marks. Run once, after 0021_evaluations.sql.
--
--   * A mark belongs to the account that made it. Nobody else reads it, not even the administration.
--   * Only the step is kept, such as 'cobros/cobrar-en-efectivo/2'. It says nothing about any student or payment.
begin;

do $$ begin
  if to_regprocedure('public.mark_evaluation(uuid, integer, boolean, date)') is null then raise exception 'No se cambió nada. Primero ejecuta 0021_evaluations.sql'; end if;
end $$;

create table public.handbook_marks (
  profile_id uuid not null references public.profiles (id) on delete cascade,
  step       text not null check (step ~ '^[a-z0-9/-]{3,150}$'),
  marked_at  timestamptz not null default now(),
  primary key (profile_id, step)
);
alter table public.handbook_marks enable row level security;
revoke all on public.handbook_marks from anon, authenticated;
grant select on public.handbook_marks to authenticated;
grant all on public.handbook_marks to service_role;
create policy read on public.handbook_marks for select to authenticated using (profile_id = (select auth.uid()));

create function public.handbook_marks() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(m.step order by m.step), '[]'::jsonb) from public.handbook_marks m where m.profile_id = auth.uid() $$;

-- Marks or clears some steps. Without steps, it clears all of this person's marks.
create function public.mark_handbook(p_steps text[], p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not (private.is_any_member() or exists (select 1 from public.reviewers r where r.profile_id = auth.uid() and r.active)) then raise exception 'NO_ACCESS'; end if;
  if p_done then
    if coalesce(cardinality(p_steps), 0) not between 1 and 50
      or (select count(*) from public.handbook_marks where profile_id = auth.uid()) > 1000 then raise exception 'BAD_STEP'; end if;
    insert into public.handbook_marks (profile_id, step) select distinct auth.uid(), s from unnest(p_steps) s on conflict do nothing;
  else
    delete from public.handbook_marks where profile_id = auth.uid() and (p_steps is null or step = any (p_steps));
  end if;
end $$;

revoke execute on function public.handbook_marks(), public.mark_handbook(text[], boolean) from public, anon;
grant execute on function public.handbook_marks(), public.mark_handbook(text[], boolean) to authenticated;
commit;
select 'Listo: cada persona tiene sus propias marcas en el handbook' as resultado;
