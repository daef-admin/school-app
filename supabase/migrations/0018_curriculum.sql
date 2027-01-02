-- Curriculum progress: the four English levels in one place. Run once, after 0017_conduct_exit.sql.
--
--   * 4 levels, 3 modules each, 12 lessons per module: 144 lessons. Every lesson has 7 phases.
--   * The level comes from the class, so nobody has to pick the right tracker.
--   * The teacher marks their own classes. The administration sees and marks all of its school.
--   * Each phase keeps the day it was taught and who marked it. Undoing a mark is allowed, and it stays in the history.
--   * A lesson is complete with its 7 phases.
begin;

create table public.level_modules (
  level_id   uuid not null references public.levels (id),
  module_num int  not null check (module_num > 0),
  name       text not null,
  primary key (level_id, module_num)
);
alter table public.level_modules enable row level security;
revoke all on public.level_modules from anon, authenticated;
grant select on public.level_modules to authenticated;
grant all on public.level_modules to service_role;
create policy read on public.level_modules for select to authenticated using (private.is_any_member());

insert into public.level_modules (level_id, module_num, name)
select l.id, v.m, v.n from (values
  ('SPR', 1, 'Identidad, Aula y Entorno Inmediato'),
  ('SPR', 2, 'Rutinas, Hogar, Habilidades y Ciudad'),
  ('SPR', 3, 'Transacciones Cotidianas, Pasado Inicial y Planes'),
  ('RTS', 1, 'Viajes, Comparaciones y Narración en Pasado'),
  ('RTS', 2, 'Planes, Obligaciones, Consejos y Preferencias'),
  ('RTS', 3, 'Experiencias de Vida, Opiniones y Actualidad'),
  ('STM', 1, 'Hábitos Pasados, Continuidad Temporal y Habilidades Sociales'),
  ('STM', 2, 'Conexión de Ideas, Condicionales y Modalidad Deductiva'),
  ('STM', 3, 'Voz Pasiva, Estilo Indirecto y Comunicación Académica/Laboral'),
  ('BUD', 1, 'Precisión Temporal, Modales Avanzados y Causativos'),
  ('BUD', 2, 'Condicionales Mixtos, Subjuntivo e Inversión Estilística'),
  ('BUD', 3, 'Argumentación Académica, Retórica y Comunicación Ejecutiva')) v(c, m, n) join public.levels l on l.code = v.c;

insert into public.lessons (level_id, module_num, lesson_num, title)
select l.id, v.m, v.n, v.t from (values
  ('SPR', 1, 1, 'Greetings, Introductions & ICEE Day 1–2'),
  ('SPR', 1, 2, 'The Alphabet, Spelling & ICEE Day 3–4'),
  ('SPR', 1, 3, 'Cardinal Numbers (0–1,000) & ICEE Day 5–6'),
  ('SPR', 1, 4, 'Days, Months, Dates & ICEE Day 7–8'),
  ('SPR', 1, 5, 'Colors, Shapes & Classroom Ambience (ICEE Day 9–10)'),
  ('SPR', 1, 6, 'Subject Pronouns & Verb To Be (Affirmative/Negative)'),
  ('SPR', 1, 7, 'Verb To Be: Yes/No & Wh- Questions'),
  ('SPR', 1, 8, 'Articles (a, an, the) & Singular/Plural Nouns'),
  ('SPR', 1, 9, 'Demonstratives (This / That / These / Those)'),
  ('SPR', 1, 10, 'Possessive Adjectives & Possessive Nouns (''s / s'')'),
  ('SPR', 1, 11, 'Family Members & Physical/Emotional Descriptions'),
  ('SPR', 1, 12, 'Classroom Instructions & Module Consolidation'),
  ('SPR', 2, 13, 'There is / There are & Parts of the House'),
  ('SPR', 2, 14, 'Prepositions of Place'),
  ('SPR', 2, 15, 'Have / Has & Personal Belongings'),
  ('SPR', 2, 16, 'Simple Present: Routines & Chores'),
  ('SPR', 2, 17, 'Adverbs of Frequency & Healthy Habits'),
  ('SPR', 2, 18, 'Hobbies & Like / Love / Hate + -ing'),
  ('SPR', 2, 19, 'Modal Verb: Can / Can''t (Abilities)'),
  ('SPR', 2, 20, 'Telling Time & Prepositions of Time (in, on, at)'),
  ('SPR', 2, 21, 'Adjectives & Adjective Order + Clothing'),
  ('SPR', 2, 22, 'Present Continuous (Actions Now)'),
  ('SPR', 2, 23, 'Simple Present vs. Present Continuous'),
  ('SPR', 2, 24, 'City Places, Weather & Module Consolidation'),
  ('SPR', 3, 25, 'Countable & Uncountable Nouns'),
  ('SPR', 3, 26, 'Some & Any'),
  ('SPR', 3, 27, 'Quantifiers: How much / How many / A lot of'),
  ('SPR', 3, 28, 'Object Pronouns'),
  ('SPR', 3, 29, 'Polite Requests & Ordering Food'),
  ('SPR', 3, 30, 'Asking for & Giving Directions'),
  ('SPR', 3, 31, 'Health & Going to the Doctor'),
  ('SPR', 3, 32, 'Past of Be (Was / Were)'),
  ('SPR', 3, 33, 'Simple Past: Regular Verbs (Spelling & Pronunciation)'),
  ('SPR', 3, 34, 'Simple Past: Irregular Verbs'),
  ('SPR', 3, 35, 'Future Plans with Be Going To'),
  ('SPR', 3, 36, 'Level A1 Capstone & Oral Certification'),
  ('RTS', 1, 1, 'Object Pronouns & Two-Object Verbs Review'),
  ('RTS', 1, 2, 'Comparative Adjectives & Modifiers'),
  ('RTS', 1, 3, 'Superlative Adjectives'),
  ('RTS', 1, 4, 'Equality Comparisons (As... as / Not as... as)'),
  ('RTS', 1, 5, 'Adverbs of Degree: Too & Enough'),
  ('RTS', 1, 6, 'Simple Past Consolidation & Wh- Questions in the Past'),
  ('RTS', 1, 7, 'Irregular Past Verbs (Expanded Narrative Set)'),
  ('RTS', 1, 8, 'Past Continuous (Background Actions)'),
  ('RTS', 1, 9, 'Simple Past vs. Past Continuous (When & While)'),
  ('RTS', 1, 10, 'Modals of Past Ability (Could / Couldn''t / Was Able To)'),
  ('RTS', 1, 11, 'Adverbs of Manner & Accepting/Declining Invitations'),
  ('RTS', 1, 12, 'Travel Planning & Module A2.1 Consolidation'),
  ('RTS', 2, 13, 'Daily Routines, Frequency & Verb Collocations'),
  ('RTS', 2, 14, 'Present Progressive for Temporary Situations & Arrangements'),
  ('RTS', 2, 15, 'Will vs. Be Going To (Decisions, Offers, Promises & Plans)'),
  ('RTS', 2, 16, 'Feelings (-ed vs. -ing Adjectives)'),
  ('RTS', 2, 17, 'Modals of Advice (Should / Shouldn''t / Ought to / Had better)'),
  ('RTS', 2, 18, 'Modals of Obligation & Prohibition (Must / Mustn''t)'),
  ('RTS', 2, 19, 'Have to / Don''t Have to (Obligation vs. Lack of Necessity)'),
  ('RTS', 2, 20, 'Modals of Possibility (May / Might / Could)'),
  ('RTS', 2, 21, 'Stating Preferences (Prefer / Would Rather)'),
  ('RTS', 2, 22, 'Making, Confirming & Canceling Appointments'),
  ('RTS', 2, 23, 'Basic Conjunctions (FANBOYS) & Sequencing Connectors'),
  ('RTS', 2, 24, 'Module A2.2 Consolidation & Applied Simulation'),
  ('RTS', 3, 25, 'Questions Review & Subject vs. Object Questions'),
  ('RTS', 3, 26, 'Present Perfect Simple (Life Experiences & Recent Results)'),
  ('RTS', 3, 27, 'Present Perfect with Ever & Never'),
  ('RTS', 3, 28, 'Present Perfect with Since & For (Duration)'),
  ('RTS', 3, 29, 'Present Perfect with Already, Yet & Just'),
  ('RTS', 3, 30, 'Present Perfect vs. Simple Past'),
  ('RTS', 3, 31, 'Tag Questions (Confirming & Checking Information)'),
  ('RTS', 3, 32, 'Zero & First Conditional (Facts & Real Possibilities)'),
  ('RTS', 3, 33, 'Expressing Opinions & Linking Ideas'),
  ('RTS', 3, 34, 'Technology & Digital Habits (Integrated Skills)'),
  ('RTS', 3, 35, 'Local & Global News (Present Perfect + Simple Past)'),
  ('RTS', 3, 36, 'Level A2 Capstone & Oral Certification'),
  ('STM', 1, 1, 'Past Habits & States (Used to vs. Would)'),
  ('STM', 1, 2, 'Be Used To & Get Used To (Adaptation & Change)'),
  ('STM', 1, 3, 'Present Perfect Continuous (Duration & Visible Evidence)'),
  ('STM', 1, 4, 'Present Perfect Simple vs. Present Perfect Continuous'),
  ('STM', 1, 5, 'Narrative Tenses Integration (Simple Past, Past Continuous & Past Perfect Intro)'),
  ('STM', 1, 6, 'Indirect Questions & Advanced Politeness'),
  ('STM', 1, 7, 'Verb Patterns I (Gerunds vs. Infinitives After Verbs)'),
  ('STM', 1, 8, 'Verb Patterns II (Verbs with Change in Meaning)'),
  ('STM', 1, 9, 'Phrasal Verbs I (Separable vs. Inseparable Core Set)'),
  ('STM', 1, 10, 'Quantifiers & Determiners Precision (All, Most, None, Both, Neither, Either)'),
  ('STM', 1, 11, 'Expressing Agreement, Disagreement & Nuanced Opinions'),
  ('STM', 1, 12, 'Module B1.1 Consolidation & Applied Communication'),
  ('STM', 2, 13, 'Defining Relative Clauses (Who, Which, That, Where, Whose)'),
  ('STM', 2, 14, 'Non-Defining Relative Clauses (Extra Information)'),
  ('STM', 2, 15, 'Second Conditional (Unreal & Hypothetical Present/Future)'),
  ('STM', 2, 16, 'Wishes & Regrets in the Present (I Wish / If Only + Past)'),
  ('STM', 2, 17, 'Modals of Deduction in the Present (Must, Might, May, Could, Can''t)'),
  ('STM', 2, 18, 'Articles Precision (A / An / The / Zero Article)'),
  ('STM', 2, 19, 'Expressing Purpose, Reason & Result (So That, In Order To, Because Of, Therefore)'),
  ('STM', 2, 20, 'Reflexive Pronouns & Reciprocal Pronouns (Each Other)'),
  ('STM', 2, 21, 'Phrasal Verbs II (Relationships, Work & Daily Challenges)'),
  ('STM', 2, 22, 'Formal vs. Informal Register in Emails & Messages'),
  ('STM', 2, 23, 'Summarizing & Paraphrasing Short Texts'),
  ('STM', 2, 24, 'Module B1.2 Consolidation & Applied Simulation'),
  ('STM', 3, 25, 'Passive Voice I (Simple Present & Simple Past)'),
  ('STM', 3, 26, 'Passive Voice II (Present Perfect, Future & Modals)'),
  ('STM', 3, 27, 'Reported Speech I (Statements & Tense Backshift)'),
  ('STM', 3, 28, 'Reported Speech II (Questions, Commands & Requests)'),
  ('STM', 3, 29, 'Third Conditional Introduction (Past Regrets & Alternative Outcomes)'),
  ('STM', 3, 30, 'Modals of Deduction in the Past (Must Have, Might Have, Can''t Have)'),
  ('STM', 3, 31, 'Participle Clauses as Adjectives & Reduced Relative Clauses'),
  ('STM', 3, 32, 'Cause, Effect & Contrast Connectors (Academic & Professional)'),
  ('STM', 3, 33, 'Describing Graphs, Trends & Data'),
  ('STM', 3, 34, 'Job Interviews, CVs & Professional Strengths'),
  ('STM', 3, 35, 'Delivering Structured Presentations & Handling Q&A'),
  ('STM', 3, 36, 'Level B1 Capstone & Oral Certification'),
  ('BUD', 1, 1, 'Tense Architecture & Aspectual Nuances Review'),
  ('BUD', 1, 2, 'Past Perfect Simple vs. Past Perfect Continuous'),
  ('BUD', 1, 3, 'Future Continuous & Future Perfect Simple'),
  ('BUD', 1, 4, 'Future Perfect Continuous & Future in the Past'),
  ('BUD', 1, 5, 'Past Modals of Criticism, Advice & Regret (Should Have, Ought to Have, Needn''t Have)'),
  ('BUD', 1, 6, 'Causative Structures (Have / Get Something Done & Make / Let / Help)'),
  ('BUD', 1, 7, 'Advanced Habitual Structures (Will / Would for Typical Behavior & Be Always + -ing)'),
  ('BUD', 1, 8, 'Gerunds & Infinitives Advanced Patterns (Passive & Perfect Forms)'),
  ('BUD', 1, 9, 'Phrasal Verbs III (Idiomatic, Metaphorical & Business Set)'),
  ('BUD', 1, 10, 'Negotiation, Persuasion & Diplomatic Hedging'),
  ('BUD', 1, 11, 'Collocations, Idioms & Lexical Precision'),
  ('BUD', 1, 12, 'Module B2.1 Consolidation & Applied Simulation'),
  ('BUD', 2, 13, 'Mixed Conditionals (Past-Present & Present-Past Links)'),
  ('BUD', 2, 14, 'Advanced Conditional Alternatives (Unless, Provided That, As Long As, In Case, Supposing)'),
  ('BUD', 2, 15, 'Unreal Past & Regrets (Wish, If Only, Would Rather, It''s High Time)'),
  ('BUD', 2, 16, 'The Mandative Subjunctive & Formal Recommendations'),
  ('BUD', 2, 17, 'Negative & Limiting Inversion for Emphasis'),
  ('BUD', 2, 18, 'Cleft Sentences for Focus & Contrast (It-Clefts & Wh-Clefts)'),
  ('BUD', 2, 19, 'Impersonal Passive & Reporting Structures (It Is Said That / He Is Believed To)'),
  ('BUD', 2, 20, 'Complex Participle Clauses (Time, Reason, Condition & Result)'),
  ('BUD', 2, 21, 'Prepositional Precision & Dependent Prepositions'),
  ('BUD', 2, 22, 'Discourse Markers for Cohesion, Concession & Reformulation'),
  ('BUD', 2, 23, 'Critical Reading, Fact vs. Opinion & Detecting Bias'),
  ('BUD', 2, 24, 'Module B2.2 Consolidation & Applied Simulation'),
  ('BUD', 3, 25, 'Academic Essay Architecture (Thesis Statements, Topic Sentences & Cohesion)'),
  ('BUD', 3, 26, 'Writing Argumentative & Discursive Essays (For, Against & Balanced Synthesis)'),
  ('BUD', 3, 27, 'Formal Reports, Proposals & Executive Summaries'),
  ('BUD', 3, 28, 'Synthesizing Multiple Sources (Written & Audio Integration)'),
  ('BUD', 3, 29, 'Advanced Pronunciation, Connected Speech & Expressive Intonation'),
  ('BUD', 3, 30, 'Persuasive Rhetoric, Storytelling & Public Speaking'),
  ('BUD', 3, 31, 'Crisis Management, Problem-Solving & High-Stakes Meetings'),
  ('BUD', 3, 32, 'Cross-Cultural Pragmatics, Humor & Subtlety'),
  ('BUD', 3, 33, 'Formal Debates & Refutation Strategies'),
  ('BUD', 3, 34, 'Academic & Professional Interviews (Comprehensive Simulation)'),
  ('BUD', 3, 35, 'Capstone Workshop: Research Synthesis & Executive Pitch'),
  ('BUD', 3, 36, 'Level B2 Capstone Defense & Graduation Oral Certification')) v(c, m, n, t) join public.levels l on l.code = v.c
on conflict (level_id, lesson_num) do update set module_num = excluded.module_num, title = excluded.title;

-- Marks go only through the functions below, so the name and the day are always right.
revoke insert, update, delete on public.class_progress from authenticated;
create trigger audit after insert or update or delete on public.class_progress for each row execute function private.audit();

-- One class, in numbers. current: the first lesson that is not complete. before: lessons of the English levels that come earlier.
create function private.class_track(p_class uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with n as (select count(*)::int as phases from public.lesson_phases),
  x as (select s.lesson_num, s.title, count(p.phase_num)::int as done from public.classes c join public.lessons s on s.level_id = c.level_id
    left join public.class_progress p on p.class_id = c.id and p.lesson_id = s.id where c.id = p_class group by s.id)
  select jsonb_build_object('lessons', count(*), 'complete', count(*) filter (where x.done >= n.phases), 'phases', count(*) * n.phases, 'phases_done', coalesce(sum(x.done), 0),
    'current', (select jsonb_build_object('num', y.lesson_num, 'title', y.title, 'done', y.done) from x y, n m where y.done < m.phases order by y.lesson_num limit 1),
    'last_on', (select max(p.completed_on) from public.class_progress p where p.class_id = p_class),
    'before', (select count(*) from public.lessons s join public.levels o on o.id = s.level_id join public.classes c on c.id = p_class join public.levels l on l.id = c.level_id where o.subject = l.subject and o.position < l.position),
    'total', (select count(*) from public.lessons s join public.levels o on o.id = s.level_id join public.classes c on c.id = p_class join public.levels l on l.id = c.level_id where o.subject = l.subject))
  from x, n group by n.phases $$;

create function private.class_head(c public.classes) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'code', c.class_code, 'level', l.name, 'cefr', l.cefr, 'school_id', s.id, 'school', s.name, 'room', c.room, 'slot', x.name,
    'teacher', t.full_name, 'teacher_photo', t.photo_path, 'active', c.status = 'active', 'track', private.class_track(c.id))
  from public.levels l join public.schools s on s.id = c.school_id left join public.class_slots x on x.id = c.slot_id left join public.staff t on t.id = c.lead_staff_id where l.id = c.level_id $$;

-- The classes of whoever asks, only of levels that have their lessons here.
create function public.curriculum_board() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(private.class_head(c) order by s.name, l.position, c.start_time nulls last, c.class_code), '[]'::jsonb)
  from public.classes c join public.levels l on l.id = c.level_id join public.schools s on s.id = c.school_id
  where c.status = 'active' and private.can_use_class(c.id) and exists (select 1 from public.lessons x where x.level_id = c.level_id) $$;

create function public.class_curriculum(p_class uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.class_head(c) || jsonb_build_object('today', private.today(),
    'phases', (select jsonb_agg(jsonb_build_object('num', f.phase_num, 'name', f.name) order by f.phase_num) from public.lesson_phases f),
    'modules', (select jsonb_agg(jsonb_build_object('num', m.module_num, 'name', m.name, 'lessons',
        (select jsonb_agg(jsonb_build_object('id', s.id, 'num', s.lesson_num, 'title', s.title, 'done',
            coalesce((select jsonb_agg(jsonb_build_object('phase', p.phase_num, 'on', p.completed_on, 'by', r.name) order by p.phase_num) from public.class_progress p
              left join lateral (select coalesce((select t.full_name from public.staff t where t.profile_id = p.recorded_by order by t.active desc limit 1), (select f.full_name from public.profiles f where f.id = p.recorded_by)) as name) r on true
              where p.class_id = c.id and p.lesson_id = s.id), '[]'::jsonb)) order by s.lesson_num)
          from public.lessons s where s.level_id = c.level_id and s.module_num = m.module_num)) order by m.module_num) from public.level_modules m where m.level_id = c.level_id))
  from public.classes c where c.id = p_class and private.can_use_class(c.id) and exists (select 1 from public.lessons x where x.level_id = c.level_id) $$;

-- Marks or undoes phases of one lesson, and gives the class back. Marking again what is already marked changes nothing.
create function public.mark_phases(p_class uuid, p_lesson uuid, p_phases int[], p_done boolean, p_on date default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c public.classes; v_on date := coalesce(p_on, private.today());
begin
  select * into c from public.classes where id = p_class for share;
  if c.id is null or private.can_use_class(c.id) is not true then raise exception 'NO_ACCESS'; end if;
  if c.status <> 'active' then raise exception 'CLASS_CLOSED'; end if;
  if not exists (select 1 from public.lessons where id = p_lesson and level_id = c.level_id) or coalesce(cardinality(p_phases), 0) = 0 or p_done is null
    or exists (select 1 from unnest(p_phases) f where f is null or f not in (select phase_num from public.lesson_phases)) then raise exception 'BAD_LESSON'; end if;
  if p_done then
    if v_on > private.today() or v_on < private.today() - 400 then raise exception 'BAD_LESSON_DATE'; end if;
    insert into public.class_progress (class_id, level_id, lesson_id, phase_num, completed_on)
      select c.id, c.level_id, p_lesson, f, v_on from (select distinct unnest(p_phases) as f) q on conflict do nothing;
  else
    delete from public.class_progress where class_id = c.id and lesson_id = p_lesson and phase_num = any (p_phases);
  end if;
  return public.class_curriculum(c.id);
end $$;

revoke execute on function private.class_track(uuid), private.class_head(public.classes) from public;
revoke execute on function public.curriculum_board(), public.class_curriculum(uuid), public.mark_phases(uuid, uuid, int[], boolean, date) from public, anon;
grant execute on function public.curriculum_board(), public.class_curriculum(uuid), public.mark_phases(uuid, uuid, int[], boolean, date) to authenticated;

do $$ begin
  if (select count(*) from public.lessons s join public.levels l on l.id = s.level_id where l.code in ('SPR', 'RTS', 'STM', 'BUD')) <> 144 or (select count(*) from public.level_modules) <> 12 then raise exception 'No se cambió nada. Se esperaban 144 lecciones y 12 módulos.'; end if;
end $$;
commit;
select 'Listo: 4 niveles, 12 módulos y 144 lecciones' as resultado;
