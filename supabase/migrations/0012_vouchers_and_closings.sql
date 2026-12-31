-- Proof of bank payments, and closing the cash by dates. Run once, after 0011_payments.sql.
--
-- What this file enforces:
--   * The school charges in cash, by transfer or by deposit. No cards.
--   * A transfer or deposit is only charged with its proof (a picture or PDF), kept in a private storage only the administration opens.
--   * A closing takes every movement of its dates that no other closing took. So no payment is ever handed over twice, and none is left out.
--   * A payment voided after its closing is taken off the next one. A saved closing never changes.
begin;

-- ---------- Proof of payment ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('vouchers', 'vouchers', false, 4194304, array['image/jpeg', 'application/pdf']);
alter table public.payments add column voucher_path text unique;

-- school/voucher/student/random.jpg, so the name says whose it is.
create function private.can_manage_voucher(p_name text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_name is null or p_name !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/voucher/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpg|pdf)$' then return false; end if;
  return private.is_school_admin(split_part(p_name, '/', 1)::uuid)
    and exists (select 1 from public.students where id = split_part(p_name, '/', 3)::uuid and school_id = split_part(p_name, '/', 1)::uuid);
end $$;
create function private.voucher_in_use(p_name text) returns boolean
language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.payments where voucher_path = p_name) $$;

create policy vouchers_read   on storage.objects for select to authenticated using (bucket_id = 'vouchers' and private.can_manage_voucher(name));
create policy vouchers_add    on storage.objects for insert to authenticated with check (bucket_id = 'vouchers' and private.can_manage_voucher(name));
create policy vouchers_remove on storage.objects for delete to authenticated using (bucket_id = 'vouchers' and private.can_manage_voucher(name) and not private.voucher_in_use(name));

-- ---------- Closings ----------
create table public.cash_closings (
  id             uuid primary key default gen_random_uuid(),
  school_id      uuid not null references public.schools (id),
  closing_code   text not null unique,                 -- POP-C001
  from_day       date not null,
  to_day         date not null,
  total          numeric(10,2) not null,
  cash_expected  numeric(10,2) not null,
  cash_delivered numeric(10,2) not null check (cash_delivered >= 0),
  note           text,
  still_owed     numeric(10,2) not null,               -- what students owed at that moment
  delivered_by   uuid references public.profiles (id) on delete set null,
  delivered_name text not null,
  received_name  text not null check (btrim(received_name) <> ''),
  created_at     timestamptz not null default now(),
  check (to_day >= from_day),
  check (cash_delivered = cash_expected or note is not null),
  unique (id, school_id)
);
create index on public.cash_closings (school_id, created_at desc);
alter table public.cash_closings enable row level security;
revoke all on public.cash_closings from anon, authenticated;
grant select on public.cash_closings to authenticated;
grant all on public.cash_closings to service_role;
create policy read on public.cash_closings for select to authenticated using (private.is_school_admin(school_id));
create trigger audit after insert or update or delete on public.cash_closings for each row execute function private.audit();

-- The closing that took the money in, and the one that took it back out if it was voided.
alter table public.payments add column closing_id uuid;
alter table public.payments add column void_closing_id uuid;
alter table public.payments add foreign key (closing_id, school_id) references public.cash_closings (id, school_id);
alter table public.payments add foreign key (void_closing_id, school_id) references public.cash_closings (id, school_id);
create index on public.payments (closing_id);
create index on public.payments (void_closing_id);

-- ---------- Same as 0011, with the proof ----------
create or replace function private.payment_json(p public.payments) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'code', p.receipt_code, 'method', p.method, 'reference', p.reference, 'voucher', p.voucher_path, 'paid_on', p.paid_on, 'received_on', p.received_on,
    'at', p.created_at, 'total', p.total, 'by', p.received_name, 'voided_on', p.voided_on, 'voided_by', p.voided_name, 'void_reason', p.void_reason,
    'student', s.full_name, 'student_code', s.student_code, 'school', c.name,
    'lines', (select jsonb_agg(jsonb_build_object('month', l.month, 'amount', l.amount, 'late_fee', l.late_fee) order by l.month nulls first, l.id) from public.payment_lines l where l.payment_id = p.id))
  from public.students s join public.schools c on c.id = s.school_id where s.id = p.student_id $$;

drop function public.save_payment(uuid, uuid, jsonb, text, date, text, numeric);
create function public.save_payment(p_id uuid, p_student uuid, p_items jsonb, p_method text, p_paid_on date, p_reference text, p_total numeric, p_voucher text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.students := private.my_student(p_student); p public.payments; v_picked jsonb; v_total numeric; v_num int; v_code text;
begin
  select * into p from public.payments where id = p_id;
  if p.id is not null then
    if p.student_id <> s.id then raise exception 'NO_ACCESS'; end if;
    return private.payment_json(p);
  end if;
  if p_id is null or p_method is null or p_method not in ('Efectivo', 'Transferencia', 'Depósito') or jsonb_typeof(p_items) is distinct from 'array' then raise exception 'PAYMENT_INCOMPLETE'; end if;
  if p_method = 'Efectivo' then p_paid_on := private.today(); p_reference := null; p_voucher := null;
  elsif p_voucher is null then raise exception 'VOUCHER_REQUIRED';
  elsif private.can_manage_voucher(p_voucher) is not true or p_voucher not like concat(s.school_id, '/voucher/', s.id, '/%') or private.voucher_in_use(p_voucher)
    or not exists (select 1 from storage.objects where bucket_id = 'vouchers' and name = p_voucher) then raise exception 'BAD_FILE'; end if;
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
  insert into public.payments (id, school_id, student_id, receipt_code, method, reference, voucher_path, paid_on, total, received_by, received_name)
  values (p_id, s.school_id, s.id, v_code, p_method, nullif(btrim(left(p_reference, 60)), ''), p_voucher, p_paid_on, v_total, auth.uid(), private.my_name()) returning * into p;
  insert into public.payment_lines (payment_id, school_id, student_id, stay_id, month, amount, late_fee)
    select p.id, s.school_id, s.id, x.stay_id, x.month, x.amount, x.late_fee from jsonb_to_recordset(v_picked) as x(stay_id uuid, month date, amount numeric, late_fee numeric);
  return private.payment_json(p);
end $$;

create or replace function public.cash_day(p_school uuid, p_day date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('school', s.name, 'day', p_day,
    'totals', (select jsonb_agg(jsonb_build_object('method', m.name, 'total', private.day_total(s.id, p_day, m.name)) order by m.n)
               from unnest(array['Efectivo', 'Transferencia', 'Depósito']) with ordinality m(name, n)),
    'payments', coalesce((select jsonb_agg(private.payment_json(p) order by p.created_at, p.receipt_code) from public.payments p where p.school_id = s.id and p.received_on = p_day), '[]'::jsonb),
    'returned', coalesce((select jsonb_agg(private.payment_json(p) order by p.receipt_code) from public.payments p where p.school_id = s.id and p.voided_on = p_day and p.received_on < p_day), '[]'::jsonb),
    'count', (select jsonb_build_object('expected', k.expected, 'counted', k.counted, 'note', k.note, 'by', k.actor_name, 'at', k.created_at) from public.cash_counts k
              where k.school_id = s.id and k.day = p_day order by k.id desc limit 1))
  from public.schools s where s.id = p_school and private.is_school_admin(s.id)
$$;

-- ---------- What a closing holds ----------
-- With p_closing: what that one took. Without it: what is still open between those two days.
--   effect 1 = the money came in;  -1 = it was given back, from a payment of another closing or other dates;  0 = came in and was voided here.
create function private.closing_moves(p_school uuid, p_from date, p_to date, p_closing uuid default null) returns table (payment_id uuid, took_in boolean, took_void boolean, effect int)
language sql stable security definer set search_path = '' as $$
  select m.id, m.i, m.v, m.i::int - m.v::int from (
    select p.id,
      case when p_closing is null then p.closing_id is null and p.received_on between p_from and p_to else p.closing_id is not distinct from p_closing end as i,
      case when p_closing is null then p.voided_on is not null and p.void_closing_id is null and p.voided_on between p_from and p_to else p.void_closing_id is not distinct from p_closing end as v
    from public.payments p where p.school_id = p_school) m
  where m.i or m.v $$;

create function private.closing_json(p_school uuid, p_from date, p_to date, p_closing uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  with m as (select x.effect, p.* from private.closing_moves(p_school, p_from, p_to, p_closing) x join public.payments p on p.id = x.payment_id),
  l as (select m.effect, y.month, y.amount, y.late_fee, y.month > date_trunc('month', m.received_on)::date as ahead from m join public.payment_lines y on y.payment_id = m.id)
  select jsonb_build_object('school', s.name, 'from', p_from, 'to', p_to,
    'total', (select coalesce(sum(effect * total), 0) from m),
    'methods', (select jsonb_agg(jsonb_build_object('method', k.name, 'total', (select coalesce(sum(m.effect * m.total), 0) from m where m.method = k.name)) order by k.n)
                from unnest(array['Efectivo', 'Transferencia', 'Depósito']) with ordinality k(name, n)),
    'enrollment', (select coalesce(sum(effect * amount) filter (where month is null), 0) from l),
    'monthly',    (select coalesce(sum(effect * amount) filter (where month is not null), 0) from l),
    'late',       (select coalesce(sum(effect * late_fee), 0) from l),
    'ahead',      (select coalesce(sum(effect * amount) filter (where ahead), 0) from l),
    'payments', coalesce((select jsonb_agg(private.payment_json(p) order by p.receipt_code) from m join public.payments p on p.id = m.id where m.effect = 1), '[]'::jsonb),
    'returned', coalesce((select jsonb_agg(private.payment_json(p) order by p.receipt_code) from m join public.payments p on p.id = m.id where m.effect = -1), '[]'::jsonb),
    'voided',   coalesce((select jsonb_agg(private.payment_json(p) order by p.receipt_code) from m join public.payments p on p.id = m.id where m.effect = 0), '[]'::jsonb))
  from public.schools s where s.id = p_school $$;

create function private.owed_now(p_school uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(c.amount + c.late_fee), 0) from public.students s cross join lateral private.charges(s.id) c where s.school_id = p_school and c.due $$;

create function private.saved_closing(k public.cash_closings) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.closing_json(k.school_id, k.from_day, k.to_day, k.id) || jsonb_build_object('id', k.id, 'code', k.closing_code, 'cash_expected', k.cash_expected, 'cash_delivered', k.cash_delivered,
    'note', k.note, 'owed', k.still_owed, 'delivered_by', k.delivered_name, 'received_by', k.received_name, 'at', k.created_at) $$;

-- ---------- What the screen uses ----------
-- first_open: the oldest day with something not closed yet, to suggest where to start.
create function public.closings(p_school uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('today', private.today(),
    'first_open', (select min(d) from (select received_on as d from public.payments where school_id = s.id and closing_id is null
                    union all select voided_on from public.payments where school_id = s.id and voided_on is not null and void_closing_id is null) x),
    'saved', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'code', k.closing_code, 'from', k.from_day, 'to', k.to_day, 'total', k.total, 'cash_delivered', k.cash_delivered,
                'delivered_by', k.delivered_name, 'received_by', k.received_name) order by k.created_at desc, k.closing_code desc) from public.cash_closings k where k.school_id = s.id), '[]'::jsonb))
  from public.schools s where s.id = p_school and private.is_school_admin(s.id) $$;

create function public.closing_preview(p_school uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.closing_json(s.id, p_from, p_to) || jsonb_build_object('owed', private.owed_now(s.id),
    'already', (select count(*) from public.payments where school_id = s.id and closing_id is not null and received_on between p_from and p_to))
  from public.schools s where s.id = p_school and private.is_school_admin(s.id) $$;

create function public.closing_detail(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select private.saved_closing(k) from public.cash_closings k where k.id = p_id and private.is_school_admin(k.school_id) $$;

-- p_total and p_cash are what the person saw. If someone charged or voided meanwhile, nothing is saved.
create function public.save_closing(p_school uuid, p_from date, p_to date, p_total numeric, p_cash numeric, p_delivered numeric, p_note text, p_received_by text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j jsonb; k public.cash_closings; v_cash numeric; v_num int; v_code text; v_note text := nullif(btrim(left(p_note, 300)), ''); v_who text := nullif(btrim(left(p_received_by, 120)), '');
begin
  if private.is_school_admin(p_school) is not true then raise exception 'NO_ACCESS'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'BAD_DATES'; end if;
  if p_to > private.today() then raise exception 'CLOSING_AHEAD'; end if;
  -- Nobody charges, voids or closes in this school until the closing is saved.
  lock table public.payments in share row exclusive mode;
  if not exists (select 1 from private.closing_moves(p_school, p_from, p_to)) then raise exception 'NOTHING_TO_CLOSE'; end if;
  j := private.closing_json(p_school, p_from, p_to);
  v_cash := (j -> 'methods' -> 0 ->> 'total')::numeric;
  if (j ->> 'total')::numeric is distinct from p_total or v_cash is distinct from p_cash then raise exception 'TOTAL_CHANGED'; end if;
  if p_delivered is null or p_delivered < 0 then raise exception 'COUNT_REQUIRED'; end if;
  if p_delivered <> v_cash and v_note is null then raise exception 'COUNT_UNEXPLAINED'; end if;
  if v_who is null then raise exception 'RECEIVER_MISSING'; end if;
  insert into private.code_counters as c values (p_school, 'closing', 1) on conflict (school_id, kind) do update set last_num = c.last_num + 1 returning last_num into v_num;
  select code || '-C' || lpad(v_num::text, greatest(3, length(v_num::text)), '0') into v_code from public.schools where id = p_school;
  insert into public.cash_closings (school_id, closing_code, from_day, to_day, total, cash_expected, cash_delivered, note, still_owed, delivered_by, delivered_name, received_name)
  values (p_school, v_code, p_from, p_to, p_total, v_cash, p_delivered, v_note, private.owed_now(p_school), auth.uid(), private.my_name(), v_who) returning * into k;
  update public.payments p set closing_id = case when m.took_in then k.id else p.closing_id end, void_closing_id = case when m.took_void then k.id else p.void_closing_id end
    from private.closing_moves(p_school, p_from, p_to) m where p.id = m.payment_id;
  return private.saved_closing(k);
end $$;

-- ---------- Who may call what ----------
revoke execute on function private.can_manage_voucher(text), private.voucher_in_use(text), private.closing_moves(uuid, date, date, uuid), private.closing_json(uuid, date, date, uuid),
  private.owed_now(uuid), private.saved_closing(public.cash_closings) from public;
grant execute on function private.can_manage_voucher(text), private.voucher_in_use(text) to authenticated;
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('save_payment', 'closings', 'closing_preview', 'closing_detail', 'save_closing') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

commit;
