-- Who receives the cash of a closing is chosen from the school's administration, never typed. Run once, after 0012_vouchers_and_closings.sql.
begin;

alter table public.cash_closings add column received_staff uuid;   -- empty only in closings saved before this file
alter table public.cash_closings add foreign key (received_staff, school_id) references public.staff (id, school_id);

-- Active employees whose access is Administration.
create function private.can_receive_cash(p_school uuid) returns setof public.staff
language sql stable security definer set search_path = '' as $$
  select t.* from public.staff t join public.staff_private p on p.staff_id = t.id where t.school_id = p_school and t.active and p.access = 'school_admin' $$;

create or replace function public.closings(p_school uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('today', private.today(),
    'first_open', (select min(d) from (select received_on as d from public.payments where school_id = s.id and closing_id is null
                    union all select voided_on from public.payments where school_id = s.id and voided_on is not null and void_closing_id is null) x),
    'receivers', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'code', t.staff_code, 'name', t.full_name, 'job', t.job_title) order by t.full_name, t.staff_code) from private.can_receive_cash(s.id) t), '[]'::jsonb),
    'saved', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'code', k.closing_code, 'from', k.from_day, 'to', k.to_day, 'total', k.total, 'cash_delivered', k.cash_delivered,
                'delivered_by', k.delivered_name, 'received_by', k.received_name) order by k.created_at desc, k.closing_code desc) from public.cash_closings k where k.school_id = s.id), '[]'::jsonb))
  from public.schools s where s.id = p_school and private.is_school_admin(s.id) $$;

-- Same as 0012, with the person chosen from that list.
drop function public.save_closing(uuid, date, date, numeric, numeric, numeric, text, text);
create function public.save_closing(p_school uuid, p_from date, p_to date, p_total numeric, p_cash numeric, p_delivered numeric, p_note text, p_receiver uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare j jsonb; k public.cash_closings; t public.staff; v_cash numeric; v_num int; v_code text; v_note text := nullif(btrim(left(p_note, 300)), '');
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
  select * into t from private.can_receive_cash(p_school) x where x.id = p_receiver;
  if t.id is null then raise exception 'RECEIVER_MISSING'; end if;
  insert into private.code_counters as c values (p_school, 'closing', 1) on conflict (school_id, kind) do update set last_num = c.last_num + 1 returning last_num into v_num;
  select code || '-C' || lpad(v_num::text, greatest(3, length(v_num::text)), '0') into v_code from public.schools where id = p_school;
  insert into public.cash_closings (school_id, closing_code, from_day, to_day, total, cash_expected, cash_delivered, note, still_owed, delivered_by, delivered_name, received_name, received_staff)
  values (p_school, v_code, p_from, p_to, p_total, v_cash, p_delivered, v_note, private.owed_now(p_school), auth.uid(), private.my_name(), t.full_name, t.id) returning * into k;
  update public.payments p set closing_id = case when m.took_in then k.id else p.closing_id end, void_closing_id = case when m.took_void then k.id else p.void_closing_id end
    from private.closing_moves(p_school, p_from, p_to) m where p.id = m.payment_id;
  return private.saved_closing(k);
end $$;

revoke execute on function private.can_receive_cash(uuid) from public;
revoke execute on function public.save_closing(uuid, date, date, numeric, numeric, numeric, text, uuid) from public, anon;
grant execute on function public.save_closing(uuid, date, date, numeric, numeric, numeric, text, uuid) to authenticated;

commit;
