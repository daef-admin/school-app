-- While a student is suspended for late payment, the months do not pile up. Run once, after 0015_pauses.sql.
--
--   * What they owed before the suspension stays the same.
--   * The month that had already begun when they were suspended is still owed.
--   * The months that begin during the suspension are not charged.
--   * The month they come back: if they return in time to pay without a late fee (from the 1st to the 17th) it is charged. Later than that, the next one is the first.
--   * A suspension for conduct does not change the payments.
begin;

create or replace function private.suspended_month(p_student uuid, p_month date, p_late_day int) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.student_pauses z
    cross join lateral (select (z.lifted_at at time zone 'America/Santo_Domingo')::date as lifted) q
    -- The day they came back. Empty while it lasts. Whoever left the school during it never came back that month.
    cross join lateral (select case when z.lifted_why = 'Dejó la academia' then (date_trunc('month', q.lifted) + interval '1 month')::date else least(q.lifted, z.until + 1) end as returned) r
    where z.student_id = p_student and z.kind = 'pago' and z.starts_on <= p_month and (r.returned is null or r.returned >= p_month + (p_late_day - 1))) $$;
revoke execute on function private.suspended_month(uuid, date, int) from public;

-- Same as 0011, without the months of a suspension.
create or replace function private.charges(p_student uuid, p_paid_on date default null)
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
    where not private.suspended_month(p_student, x.d, f.late_day)
  )
  select e.id, e.d, e.amount, e.late, e.old, e.due, e.overdue, row_number() over (partition by e.old order by e.d nulls first)
  from every e
  where not exists (select 1 from public.payment_lines l where l.counts and l.student_id = p_student and (l.month = e.d or (e.d is null and l.month is null and l.stay_id = e.id)))
    and not exists (select 1 from public.debt_waivers w where w.student_id = p_student and (w.month = e.d or (e.d is null and w.month is null and w.stay_id = e.id)))
$$;

-- Same as 0011, and it says since when they are suspended.
create or replace function public.student_account(p_student uuid, p_paid_on date default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', s.id, 'school_id', s.school_id, 'school', c.name, 'code', s.student_code, 'name', s.full_name, 'photo', s.photo_path, 'active', s.status = 'active', 'today', private.today(),
    'phone', p.phone,
    'guardian', (select jsonb_build_object('name', g.full_name, 'phone', g.phone, 'relationship', x.relationship) from public.student_guardians x join public.guardians g on g.id = x.guardian_id
                 where x.student_id = s.id order by x.is_primary desc limit 1),
    'classes', coalesce((select jsonb_agg(concat_ws(', ', l.name, k.name) order by l.position) from public.enrollments e join public.classes q on q.id = e.class_id
                 join public.levels l on l.id = q.level_id left join public.class_slots k on k.id = q.slot_id where e.student_id = s.id and e.status = 'active'), '[]'::jsonb),
    'suspended_on', (select min(z.starts_on) from private.open_pauses(s.id) z where z.kind = 'pago'),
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

revoke execute on function private.charges(uuid, date) from public;
revoke execute on function public.student_account(uuid, date) from public, anon;
grant execute on function public.student_account(uuid, date) to authenticated;
commit;
select 'Listo: en la suspensión por pago no se acumulan meses' as resultado;
