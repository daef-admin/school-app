-- Payments: enrollment fee, monthly fee, late fee, receipts and the day's cash. Run once, after 0010_admissions.sql.
--
-- What this file enforces:
--   * Only the school's administration sees or touches money. Teachers and visitors get nothing.
--   * Nobody writes these tables by hand: only the functions below do, and each one checks who is asking.
--   * One monthly fee per student, no matter how many subjects. Never the same month twice.
--   * A charge is paid whole or not at all, oldest first. Up to six months ahead.
--   * The late fee is added once to each month, from the day the school decides. The first month of someone who enters has none.
--   * A mistaken payment is voided with a reason. Nothing is ever erased, and every change stays in the audit trail.
--   * Prices have a starting month, so a new price never changes an old debt.
-- La Vega has no price yet, so it charges nothing until its enrollment fee is decided.
begin;

-- ---------- Prices ----------
create table public.school_fees (
  school_id  uuid not null references public.schools (id),
  from_month date not null check (extract(day from from_month) = 1),
  enrollment numeric(10,2) not null check (enrollment >= 0),
  monthly    numeric(10,2) not null check (monthly > 0),
  late_fee   numeric(10,2) not null check (late_fee >= 0),
  late_day   int not null check (late_day between 2 and 28),      -- 18 = the 17th is still on time
  primary key (school_id, from_month)
);
insert into public.school_fees (school_id, from_month, enrollment, monthly, late_fee, late_day)
  select id, '2027-01-01', 300, 300, 50, 18 from public.schools where code = 'POP';

-- ---------- Each time a student enters the school ----------
-- Someone who leaves and comes back has two: the first one keeps its debt apart.
create table public.student_stays (
  id             uuid primary key default gen_random_uuid(),
  school_id      uuid not null,
  student_id     uuid not null,
  starts_month   date not null check (extract(day from starts_month) = 1),
  ends_month     date check (extract(day from ends_month) = 1),   -- last month they owe; empty = still here
  pays_enrollment boolean not null default true,                  -- also means: no late fee the first month
  end_reason     text,
  created_at     timestamptz not null default clock_timestamp(),
  unique (id, student_id),
  foreign key (student_id, school_id) references public.students (id, school_id)
);
create index on public.student_stays (student_id);
create index on public.student_stays (school_id);
create unique index one_open_stay on public.student_stays (student_id) where ends_month is null;

-- ---------- Payments ----------
create table public.payments (
  id            uuid primary key,                       -- the screen makes it, so pressing twice never charges twice
  school_id     uuid not null,
  student_id    uuid not null,
  receipt_code  text not null unique,                   -- POP-R0001
  method        text not null check (method in ('Efectivo', 'Transferencia', 'Tarjeta', 'Depósito')),
  reference     text,
  paid_on       date not null,                          -- the bank's date in a transfer or deposit
  received_on   date not null default private.today(),  -- the day it entered the system: this one counts for the cash
  total         numeric(10,2) not null check (total > 0),
  received_by   uuid references public.profiles (id) on delete set null,
  received_name text not null,
  created_at    timestamptz not null default now(),
  voided_on     date,
  voided_name   text,
  void_reason   text,
  check (paid_on <= received_on),
  check ((voided_on is null) = (void_reason is null)),
  unique (id, student_id),
  foreign key (student_id, school_id) references public.students (id, school_id)
);
create index on public.payments (school_id, received_on);
create index on public.payments (school_id, voided_on) where voided_on is not null;
create index on public.payments (student_id);

create table public.payment_lines (
  id         bigint generated always as identity primary key,
  payment_id uuid not null,
  school_id  uuid not null references public.schools (id),
  student_id uuid not null,
  stay_id    uuid not null,
  month      date,                                      -- empty = the enrollment fee
  amount     numeric(10,2) not null check (amount >= 0),
  late_fee   numeric(10,2) not null default 0 check (late_fee >= 0),
  counts     boolean not null default true,             -- false once the payment is voided
  foreign key (payment_id, student_id) references public.payments (id, student_id),
  foreign key (stay_id, student_id) references public.student_stays (id, student_id)
);
create index on public.payment_lines (payment_id);
create index on public.payment_lines (school_id);
create unique index one_month_paid on public.payment_lines (student_id, month) where counts and month is not null;
create unique index one_enrollment_paid on public.payment_lines (stay_id) where counts and month is null;

-- An old debt the administration decided not to collect, with the reason in writing.
create table public.debt_waivers (
  id         bigint generated always as identity primary key,
  school_id  uuid not null references public.schools (id),
  student_id uuid not null,
  stay_id    uuid not null,
  month      date,
  amount     numeric(10,2) not null,
  reason     text not null check (btrim(reason) <> ''),
  actor_id   uuid references public.profiles (id) on delete set null,
  actor_name text not null,
  created_on date not null default private.today(),
  foreign key (stay_id, student_id) references public.student_stays (id, student_id)
);
create index on public.debt_waivers (school_id);
create unique index one_month_waived on public.debt_waivers (student_id, month) where month is not null;
create unique index one_enrollment_waived on public.debt_waivers (stay_id) where month is null;

create table public.cash_counts (
  id         bigint generated always as identity primary key,
  school_id  uuid not null references public.schools (id),
  day        date not null,
  expected   numeric(10,2) not null,
  counted    numeric(10,2) not null check (counted >= 0),
  note       text,
  actor_id   uuid references public.profiles (id) on delete set null,
  actor_name text not null,
  created_at timestamptz not null default now(),
  check (counted = expected or note is not null)
);
create index on public.cash_counts (school_id, day);

-- ---------- Access ----------
do $$
declare t text;
begin
  foreach t in array array['school_fees', 'student_stays', 'payments', 'payment_lines', 'debt_waivers', 'cash_counts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('create policy read on public.%I for select to authenticated using (private.is_school_admin(school_id))', t);
    execute format('create trigger audit after insert or update or delete on public.%I for each row execute function private.audit()', t);
  end loop;
end $$;

-- ---------- Entering and leaving ----------
create function private.this_month() returns date
language sql stable set search_path = '' as $$ select date_trunc('month', private.today())::date $$;

-- A new student, or one who is active again, starts owing the enrollment fee and that month.
create function private.follow_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'active' then
    insert into public.student_stays (school_id, student_id, starts_month)
    select new.school_id, new.id, greatest(private.this_month(), (select min(from_month) from public.school_fees where school_id = new.school_id))
    where not exists (select 1 from public.student_stays where student_id = new.id and ends_month is null);
  else
    update public.student_stays set ends_month = greatest(private.this_month(), starts_month) where student_id = new.id and ends_month is null;
  end if;
  return null;
end $$;

-- Those already in the school: they start in January and do not pay enrollment, unless they came in through an admission.
insert into public.student_stays (school_id, student_id, starts_month, pays_enrollment)
  select s.school_id, s.id, greatest(private.this_month(), (select min(from_month) from public.school_fees f where f.school_id = s.school_id)),
    exists (select 1 from public.admissions a where a.student_id = s.id)
  from public.students s where s.status = 'active';

create trigger follow_status_new after insert on public.students for each row execute function private.follow_status();
create trigger follow_status after update of status on public.students for each row when (old.status is distinct from new.status) execute function private.follow_status();

-- ---------- What a student owes ----------
-- Everything not paid yet, up to six months ahead, priced as if it were paid on p_paid_on.
--   old:     from a stay that already ended. The administration may also decide not to collect it.
--   due:     to be paid now. The rest are months in advance.
--   overdue: its time already passed.
create function private.charges(p_student uuid, p_paid_on date default null)
returns table (stay_id uuid, month date, amount numeric, late_fee numeric, old boolean, due boolean, overdue boolean, place bigint)
language sql stable security definer set search_path = '' as $$
  with k as (select private.today() as today, private.this_month() as m, coalesce(p_paid_on, private.today()) as paid),
  months as (  -- a month that touches two stays belongs to the newest
    select distinct on (g.d) t.id, t.school_id, t.ends_month, g.d::date as d, t.pays_enrollment and g.d = t.starts_month as entering
    from public.student_stays t cross join k
    cross join lateral generate_series(t.starts_month::timestamp, coalesce(t.ends_month, (greatest(k.m, t.starts_month) + interval '6 months')::date)::timestamp, interval '1 month') g(d)
    where t.student_id = p_student order by g.d, t.created_at desc
  ),
  every as (
    select t.id, null::date as d, f.enrollment as amount, 0::numeric as late, t.ends_month is not null as old, true as due, k.m > t.starts_month as overdue
    from public.student_stays t cross join k
    cross join lateral (select * from public.school_fees x where x.school_id = t.school_id and x.from_month <= t.starts_month order by x.from_month desc limit 1) f
    where t.student_id = p_student and t.pays_enrollment and f.enrollment > 0
    union all
    select x.id, x.d, f.monthly, case when not x.entering and k.paid >= x.d + (f.late_day - 1) then f.late_fee else 0 end,
      x.ends_month is not null, x.d <= k.m or x.entering, case when x.entering then k.m > x.d else k.today >= x.d + (f.late_day - 1) end
    from months x cross join k
    cross join lateral (select * from public.school_fees y where y.school_id = x.school_id and y.from_month <= x.d order by y.from_month desc limit 1) f
  )
  select e.id, e.d, e.amount, e.late, e.old, e.due, e.overdue, row_number() over (partition by e.old order by e.d nulls first)
  from every e
  where not exists (select 1 from public.payment_lines l where l.counts and l.student_id = p_student and (l.month = e.d or (e.d is null and l.month is null and l.stay_id = e.id)))
    and not exists (select 1 from public.debt_waivers w where w.student_id = p_student and (w.month = e.d or (e.d is null and w.month is null and w.stay_id = e.id)))
$$;

-- The student, if this person administers the school. Locked until the change is done.
create function private.my_student(p_student uuid) returns public.students
language plpgsql security definer set search_path = '' as $$
declare s public.students;
begin
  select * into s from public.students where id = p_student for update;
  if s.id is null or private.is_school_admin(s.school_id) is not true then raise exception 'NO_ACCESS'; end if;
  return s;
end $$;

create function private.payment_json(p public.payments) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'code', p.receipt_code, 'method', p.method, 'reference', p.reference, 'paid_on', p.paid_on, 'received_on', p.received_on,
    'at', p.created_at, 'total', p.total, 'by', p.received_name, 'voided_on', p.voided_on, 'voided_by', p.voided_name, 'void_reason', p.void_reason,
    'student', s.full_name, 'student_code', s.student_code, 'school', c.name,
    'lines', (select jsonb_agg(jsonb_build_object('month', l.month, 'amount', l.amount, 'late_fee', l.late_fee) order by l.month nulls first, l.id) from public.payment_lines l where l.payment_id = p.id))
  from public.students s join public.schools c on c.id = s.school_id where s.id = p.student_id $$;

-- ---------- What the screen reads ----------
create function public.billing_board() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('today', private.today(),
    'schools', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'fees',
        (select jsonb_build_object('enrollment', f.enrollment, 'monthly', f.monthly, 'late_fee', f.late_fee, 'late_day', f.late_day, 'from_month', f.from_month) from public.school_fees f
          where f.school_id = s.id order by f.from_month <= private.today() desc, case when f.from_month <= private.today() then f.from_month end desc, f.from_month limit 1)) order by s.code <> 'POP', s.name)
      from public.schools s where s.active and private.is_school_admin(s.id)), '[]'::jsonb),
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'school_id', s.school_id, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path, 'active', s.status = 'active',
        'has_class', exists (select 1 from public.enrollments e where e.student_id = s.id and e.status = 'active'),
        'due', o.due, 'old', o.old, 'overdue', o.overdue, 'since', o.since) order by s.full_name, s.student_code)
      from public.students s cross join lateral (
        select coalesce(sum(c.amount + c.late_fee) filter (where c.due and not c.old), 0) as due, coalesce(sum(c.amount + c.late_fee) filter (where c.old), 0) as old,
               coalesce(bool_or(c.overdue and not c.old), false) as overdue, min(c.month) filter (where c.overdue and not c.old) as since
        from private.charges(s.id) c) o
      where private.is_school_admin(s.school_id)), '[]'::jsonb))
$$;

-- One student. p_paid_on is the bank's date of a transfer, because it decides the late fee.
create function public.student_account(p_student uuid, p_paid_on date default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'school_id', s.school_id, 'school', c.name, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path, 'active', s.status = 'active', 'today', private.today(),
    'phone', p.phone,
    'guardian', (select jsonb_build_object('name', g.full_name, 'phone', g.phone, 'relationship', x.relationship) from public.student_guardians x join public.guardians g on g.id = x.guardian_id
                 where x.student_id = s.id order by x.is_primary desc limit 1),
    'classes', coalesce((select jsonb_agg(concat_ws(', ', l.name, k.name) order by l.position) from public.enrollments e join public.classes q on q.id = e.class_id
                 join public.levels l on l.id = q.level_id left join public.class_slots k on k.id = q.slot_id where e.student_id = s.id and e.status = 'active'), '[]'::jsonb),
    'since', (select t.starts_month from public.student_stays t where t.student_id = s.id and t.ends_month is null),
    'left', (select jsonb_build_object('month', t.ends_month, 'reason', t.end_reason) from public.student_stays t where t.student_id = s.id and t.ends_month is not null order by t.created_at desc limit 1),
    'charges', coalesce((select jsonb_agg(jsonb_build_object('stay', h.stay_id, 'month', h.month, 'amount', h.amount, 'late_fee', h.late_fee, 'old', h.old, 'due', h.due, 'overdue', h.overdue)
                 order by h.old desc, h.month nulls first) from private.charges(s.id, p_paid_on) h), '[]'::jsonb),
    'waived', coalesce((select jsonb_agg(jsonb_build_object('month', w.month, 'amount', w.amount, 'reason', w.reason, 'by', w.actor_name, 'on', w.created_on) order by w.id desc)
                 from public.debt_waivers w where w.student_id = s.id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(private.payment_json(y) order by y.created_at desc, y.receipt_code desc) from public.payments y where y.student_id = s.id), '[]'::jsonb))
  from public.students s join public.schools c on c.id = s.school_id left join public.student_private p on p.student_id = s.id
  where s.id = p_student and private.is_school_admin(s.school_id)
$$;

-- The money of one day: what came in, less what was given back that day from earlier payments.
create function private.day_total(p_school uuid, p_day date, p_method text) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case when received_on = p_day then total else 0 end - case when voided_on = p_day then total else 0 end), 0)
  from public.payments where school_id = p_school and method = p_method and (received_on = p_day or voided_on = p_day) $$;

create function public.cash_day(p_school uuid, p_day date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('school', s.name, 'day', p_day,
    'totals', (select jsonb_agg(jsonb_build_object('method', m.name, 'total', private.day_total(s.id, p_day, m.name)) order by m.n)
               from unnest(array['Efectivo', 'Transferencia', 'Tarjeta', 'Depósito']) with ordinality m(name, n)),
    'payments', coalesce((select jsonb_agg(private.payment_json(p) order by p.created_at, p.receipt_code) from public.payments p where p.school_id = s.id and p.received_on = p_day), '[]'::jsonb),
    'returned', coalesce((select jsonb_agg(private.payment_json(p) order by p.receipt_code) from public.payments p where p.school_id = s.id and p.voided_on = p_day and p.received_on < p_day), '[]'::jsonb),
    'count', (select jsonb_build_object('expected', k.expected, 'counted', k.counted, 'note', k.note, 'by', k.actor_name, 'at', k.created_at) from public.cash_counts k
              where k.school_id = s.id and k.day = p_day order by k.id desc limit 1))
  from public.schools s where s.id = p_school and private.is_school_admin(s.id)
$$;

-- ---------- What the screen changes ----------
-- p_items: [{"stay": "...", "month": "2027-01-01"}], with month empty for the enrollment fee.
-- p_total is what the person saw on the screen. If it is no longer true (it turned the 18th, someone else charged), nothing is saved.
create function public.save_payment(p_id uuid, p_student uuid, p_items jsonb, p_method text, p_paid_on date, p_reference text, p_total numeric) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.students := private.my_student(p_student); p public.payments; v_picked jsonb; v_total numeric; v_num int; v_code text;
begin
  select * into p from public.payments where id = p_id;
  if p.id is not null then
    if p.student_id <> s.id then raise exception 'NO_ACCESS'; end if;
    return private.payment_json(p);
  end if;
  if p_id is null or p_method is null or p_method not in ('Efectivo', 'Transferencia', 'Tarjeta', 'Depósito') or jsonb_typeof(p_items) is distinct from 'array' then raise exception 'PAYMENT_INCOMPLETE'; end if;
  if p_method in ('Efectivo', 'Tarjeta') then p_paid_on := private.today(); end if;
  if p_paid_on is null or p_paid_on > private.today() or p_paid_on < private.today() - 31 then raise exception 'BAD_PAID_DATE'; end if;

  if jsonb_array_length(p_items) = 0 then raise exception 'PAYMENT_INCOMPLETE'; end if;
  select jsonb_agg(to_jsonb(c)), sum(c.amount + c.late_fee) into v_picked, v_total from private.charges(s.id, p_paid_on) c
    where exists (select 1 from jsonb_array_elements(p_items) i where (i ->> 'stay')::uuid = c.stay_id and (i ->> 'month')::date is not distinct from c.month);
  if coalesce(jsonb_array_length(v_picked), 0) <> jsonb_array_length(p_items) or v_total is distinct from p_total then raise exception 'TOTAL_CHANGED'; end if;
  -- Without gaps: the first ones owed come first. The debt from before they left does not get in the way.
  if exists (select 1 from jsonb_array_elements(v_picked) x where not (x ->> 'old')::boolean
             having count(*) <> max((x ->> 'place')::int)) then raise exception 'PAY_IN_ORDER'; end if;

  insert into private.code_counters as k values (s.school_id, 'receipt', 1) on conflict (school_id, kind) do update set last_num = k.last_num + 1 returning last_num into v_num;
  select code || '-R' || lpad(v_num::text, greatest(4, length(v_num::text)), '0') into v_code from public.schools where id = s.school_id;
  insert into public.payments (id, school_id, student_id, receipt_code, method, reference, paid_on, total, received_by, received_name)
  values (p_id, s.school_id, s.id, v_code, p_method, nullif(btrim(left(p_reference, 60)), ''), p_paid_on, v_total, auth.uid(), private.my_name()) returning * into p;
  insert into public.payment_lines (payment_id, school_id, student_id, stay_id, month, amount, late_fee)
    select p.id, s.school_id, s.id, x.stay_id, x.month, x.amount, x.late_fee from jsonb_to_recordset(v_picked) as x(stay_id uuid, month date, amount numeric, late_fee numeric);
  return private.payment_json(p);
end $$;

create function public.void_payment(p_id uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.payments; s public.students;
begin
  select * into p from public.payments where id = p_id;
  s := private.my_student(p.student_id);
  if nullif(btrim(p_reason), '') is null then raise exception 'REASON_REQUIRED'; end if;
  update public.payments set voided_on = private.today(), voided_name = private.my_name(), void_reason = btrim(left(p_reason, 300))
    where id = p.id and voided_on is null returning * into p;
  if p.id is null then raise exception 'ALREADY_VOID'; end if;
  update public.payment_lines set counts = false where payment_id = p.id;
  return private.payment_json(p);
end $$;

-- All the old debt at once: collected on the screen, or left behind here.
create function public.waive_old_debt(p_student uuid, p_reason text, p_total numeric) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.students := private.my_student(p_student);
begin
  if nullif(btrim(p_reason), '') is null then raise exception 'REASON_REQUIRED'; end if;
  if (select sum(c.amount + c.late_fee) from private.charges(s.id) c where c.old) is distinct from p_total then raise exception 'TOTAL_CHANGED'; end if;
  insert into public.debt_waivers (school_id, student_id, stay_id, month, amount, reason, actor_id, actor_name)
    select s.school_id, s.id, c.stay_id, c.month, c.amount + c.late_fee, btrim(left(p_reason, 300)), auth.uid(), private.my_name() from private.charges(s.id) c where c.old;
end $$;

-- The student left. p_last is the last month they owe; the month before they entered means they never started and owe nothing.
create function public.student_left(p_student uuid, p_last date, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.students := private.my_student(p_student); t public.student_stays; v_reason text := nullif(btrim(left(p_reason, 200)), '');
begin
  if v_reason is null then raise exception 'REASON_REQUIRED'; end if;
  select * into t from public.student_stays where student_id = s.id and ends_month is null;
  if s.status <> 'active' or t.id is null then raise exception 'ACCOUNT_CHANGED'; end if;
  if p_last is null or extract(day from p_last) <> 1 or p_last < (t.starts_month - interval '1 month')::date or p_last > greatest(private.this_month(), t.starts_month) then raise exception 'BAD_LAST_MONTH'; end if;
  perform 1 from public.schools where id = s.school_id for no key update;
  update public.student_stays set ends_month = p_last, end_reason = v_reason, pays_enrollment = pays_enrollment
      and (p_last >= starts_month or exists (select 1 from public.payment_lines l where l.stay_id = t.id and l.counts and l.month is null)) where id = t.id;
  update public.enrollments set status = 'withdrawn', ended_on = private.today(), status_reason = v_reason where student_id = s.id and status = 'active';
  delete from public.class_waitlist where student_id = s.id;
  update public.students set status = 'inactive' where id = s.id;
end $$;

create function public.save_cash_count(p_school uuid, p_day date, p_expected numeric, p_counted numeric, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_expected numeric; v_note text := nullif(btrim(left(p_note, 300)), '');
begin
  if private.is_school_admin(p_school) is not true then raise exception 'NO_ACCESS'; end if;
  if p_day is null or p_day > private.today() or p_counted is null or p_counted < 0 then raise exception 'COUNT_REQUIRED'; end if;
  v_expected := private.day_total(p_school, p_day, 'Efectivo');
  if v_expected is distinct from p_expected then raise exception 'TOTAL_CHANGED'; end if;
  if p_counted <> v_expected and v_note is null then raise exception 'COUNT_UNEXPLAINED'; end if;
  insert into public.cash_counts (school_id, day, expected, counted, note, actor_id, actor_name) values (p_school, p_day, v_expected, p_counted, v_note, auth.uid(), private.my_name());
end $$;

-- ---------- Who may call what ----------
revoke execute on function private.this_month(), private.follow_status(), private.charges(uuid, date), private.my_student(uuid), private.payment_json(public.payments), private.day_total(uuid, date, text) from public;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in
    ('billing_board', 'student_account', 'cash_day', 'save_payment', 'void_payment', 'waive_old_debt', 'student_left', 'save_cash_count') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;
