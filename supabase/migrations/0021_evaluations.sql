-- Evaluations inside each Curriculum Progress Tracker: one after every 6 lessons, two per module, six per level. The first covers the first 6 lessons of the module; the second, all 12. Run once, after 0020_pending_list.sql.
--
--   * Like the lessons, an evaluation belongs to the CLASS. Here is only whether it was given, which day, and who marked it. Scores come later, in the grade register.
--   * It is due when the lessons it covers are complete. The percentage of the level still counts only lessons; a level is finished with its lessons and its evaluations.
--   * Undoing a mark is allowed, and it stays in the history.
begin;

do $$ begin
  if to_regprocedure('private.application_pending(public.job_applications)') is null then raise exception 'No se cambió nada. Primero ejecuta 0020_pending_list.sql'; end if;
end $$;

create table public.level_evaluations (
  level_id    uuid not null,
  eval_num    int  not null check (eval_num > 0),
  module_num  int  not null,
  from_lesson int  not null,
  to_lesson   int  not null check (to_lesson >= from_lesson),
  primary key (level_id, eval_num),
  foreign key (level_id, module_num)  references public.level_modules (level_id, module_num),
  foreign key (level_id, from_lesson) references public.lessons (level_id, lesson_num),
  foreign key (level_id, to_lesson)   references public.lessons (level_id, lesson_num)
);
create table public.class_evaluations (
  class_id    uuid not null,
  level_id    uuid not null,
  eval_num    int  not null,
  given_on    date not null,
  recorded_by uuid references public.profiles (id),
  created_at  timestamptz not null default now(),
  primary key (class_id, eval_num),
  foreign key (class_id, level_id) references public.classes (id, level_id) on delete cascade,
  foreign key (level_id, eval_num) references public.level_evaluations (level_id, eval_num)
);

-- Everyone who works here may read the plan; marks are read by class, and written only through mark_evaluation.
alter table public.level_evaluations enable row level security;
alter table public.class_evaluations enable row level security;
revoke all on public.level_evaluations, public.class_evaluations from anon, authenticated;
grant select on public.level_evaluations, public.class_evaluations to authenticated;
grant all on public.level_evaluations, public.class_evaluations to service_role;
create policy read on public.level_evaluations for select to authenticated using (private.is_any_member());
create policy read on public.class_evaluations for select to authenticated using (private.can_use_class(class_id));
create trigger stamp before insert or update on public.class_evaluations for each row execute function private.stamp();
create trigger audit after insert or update or delete on public.class_evaluations for each row execute function private.audit();

insert into public.level_evaluations (level_id, eval_num, module_num, from_lesson, to_lesson)
select m.level_id, (m.module_num - 1) * 2 + h, m.module_num, (m.module_num - 1) * 12 + 1, (m.module_num - 1) * 12 + h * 6
from public.level_modules m, generate_series(1, 2) h;

-- Same numbers as before, plus the evaluations. due: the first one whose lessons are all complete and has not been given.
create or replace function private.class_track(p_class uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with n as (select count(*)::int as phases from public.lesson_phases),
  x as (select s.lesson_num, s.title, count(p.phase_num)::int as done from public.classes c join public.lessons s on s.level_id = c.level_id
    left join public.class_progress p on p.class_id = c.id and p.lesson_id = s.id where c.id = p_class group by s.id),
  e as (select v.eval_num, v.from_lesson, v.to_lesson, g.given_on,
      not exists (select 1 from x, n where x.lesson_num between v.from_lesson and v.to_lesson and x.done < n.phases) as ready
    from public.classes c join public.level_evaluations v on v.level_id = c.level_id
    left join public.class_evaluations g on g.class_id = c.id and g.eval_num = v.eval_num where c.id = p_class)
  select jsonb_build_object('lessons', count(*), 'complete', count(*) filter (where x.done >= n.phases), 'phases', count(*) * n.phases, 'phases_done', coalesce(sum(x.done), 0),
    'current', (select jsonb_build_object('num', y.lesson_num, 'title', y.title, 'done', y.done) from x y, n m where y.done < m.phases order by y.lesson_num limit 1),
    'evals', (select count(*) from e), 'evals_done', (select count(*) from e where e.given_on is not null),
    'due', (select jsonb_build_object('num', e.eval_num, 'from', e.from_lesson, 'to', e.to_lesson) from e where e.given_on is null and e.ready order by e.eval_num limit 1),
    'last_on', greatest((select max(p.completed_on) from public.class_progress p where p.class_id = p_class), (select max(e.given_on) from e)),
    'before', (select count(*) from public.lessons s join public.levels o on o.id = s.level_id join public.classes c on c.id = p_class join public.levels l on l.id = c.level_id where o.subject = l.subject and o.position < l.position),
    'total', (select count(*) from public.lessons s join public.levels o on o.id = s.level_id join public.classes c on c.id = p_class join public.levels l on l.id = c.level_id where o.subject = l.subject))
  from x, n group by n.phases $$;

create function private.class_evaluation_list(c public.classes) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('num', v.eval_num, 'module', v.module_num, 'from', v.from_lesson, 'to', v.to_lesson, 'on', g.given_on, 'by',
      coalesce((select t.full_name from public.staff t where t.profile_id = g.recorded_by order by t.active desc limit 1), (select f.full_name from public.profiles f where f.id = g.recorded_by))) order by v.eval_num), '[]'::jsonb)
  from public.level_evaluations v left join public.class_evaluations g on g.class_id = c.id and g.eval_num = v.eval_num where v.level_id = c.level_id $$;

create or replace function public.class_curriculum(p_class uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.class_head(c) || jsonb_build_object('today', private.today(), 'evaluations', private.class_evaluation_list(c),
    'phases', (select jsonb_agg(jsonb_build_object('num', f.phase_num, 'name', f.name) order by f.phase_num) from public.lesson_phases f),
    'modules', (select jsonb_agg(jsonb_build_object('num', m.module_num, 'name', m.name, 'lessons',
        (select jsonb_agg(jsonb_build_object('id', s.id, 'num', s.lesson_num, 'title', s.title, 'done',
            coalesce((select jsonb_agg(jsonb_build_object('phase', p.phase_num, 'on', p.completed_on, 'by', r.name) order by p.phase_num) from public.class_progress p
              left join lateral (select coalesce((select t.full_name from public.staff t where t.profile_id = p.recorded_by order by t.active desc limit 1), (select f.full_name from public.profiles f where f.id = p.recorded_by)) as name) r on true
              where p.class_id = c.id and p.lesson_id = s.id), '[]'::jsonb)) order by s.lesson_num)
          from public.lessons s where s.level_id = c.level_id and s.module_num = m.module_num)) order by m.module_num) from public.level_modules m where m.level_id = c.level_id))
  from public.classes c where c.id = p_class and private.can_use_class(c.id) and exists (select 1 from public.lessons x where x.level_id = c.level_id) $$;

-- Marks or undoes one evaluation, and gives the class back. Marking again what is already marked changes nothing.
create function public.mark_evaluation(p_class uuid, p_eval int, p_done boolean, p_on date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.classes; v_on date := coalesce(p_on, private.today());
begin
  select * into c from public.classes where id = p_class for share;
  if c.id is null or private.can_use_class(c.id) is not true then raise exception 'NO_ACCESS'; end if;
  if c.status <> 'active' then raise exception 'CLASS_CLOSED'; end if;
  if p_done is null or not exists (select 1 from public.level_evaluations where level_id = c.level_id and eval_num = p_eval) then raise exception 'BAD_EVALUATION'; end if;
  if p_done then
    if v_on > private.today() or v_on < private.today() - 400 then raise exception 'BAD_EVAL_DATE'; end if;
    insert into public.class_evaluations (class_id, level_id, eval_num, given_on) values (c.id, c.level_id, p_eval, v_on) on conflict do nothing;
  else
    delete from public.class_evaluations where class_id = c.id and eval_num = p_eval;
  end if;
  return public.class_curriculum(c.id);
end $$;

revoke execute on function private.class_evaluation_list(public.classes) from public;
revoke execute on function public.mark_evaluation(uuid, int, boolean, date) from public, anon;
grant execute on function public.mark_evaluation(uuid, int, boolean, date) to authenticated;

do $$ begin
  if (select count(*) from public.level_evaluations) <> 24
    or exists (select 1 from public.level_evaluations v where (select count(*) from public.lessons s where s.level_id = v.level_id and s.module_num = v.module_num and s.lesson_num between v.from_lesson and v.to_lesson) <> case when v.eval_num % 2 = 1 then 6 else 12 end)
  then raise exception 'No se cambió nada. Se esperaban 24 evaluaciones, una cada 6 lecciones.'; end if;
end $$;
commit;
select 'Listo: 24 evaluaciones, 6 por nivel, una cada 6 lecciones' as resultado;
