-- Staff logins can no longer read supplier cost or commission from the database (review, 2026-12-21).
-- 20261202000001 gave the team every booking row again. The app hides the cost from staff, but a staff login could still
-- read it straight from the API. Now:
--   * booking_lines: logged-in users may SELECT only the columns listed below. Cost, commission, cancellation charge
--     and the supplier's refund are not among them. Adding and changing them stays allowed, so staff still enter prices.
--   * v_booking_money: the one place those figures are read from. They are empty for anyone who may not see profit.
--   * the money views read v_booking_money; the boss-only money functions run with owner rights.
-- A column added to booking_lines later must be granted here-style (grant select (new_column) ...) before the app can read it.
-- The app must be deployed together with this migration: the older app selects every booking column and would show none.

-- ============================================================ booking money
-- Rows: the team, and code running with owner rights (triggers, scheduled jobs), which has no logged-in user.
create view public.v_booking_money with (security_barrier = true) as
select l.id, l.case_id, l.supplier_id, l.status, l.supplier_due_date,
       public.line_billed(l) as billed,
       public.line_sale(l) as sale,
       public.line_supplier_payable(l) > 0 as has_payable,
       case when p.ok then l.supplier_cost end as supplier_cost,
       case when p.ok then l.commission_type end as commission_type,
       case when p.ok then l.commission_value end as commission_value,
       case when p.ok then l.commission_amount end as commission_amount,
       case when p.ok then l.cancellation_charge end as cancellation_charge,
       case when p.ok then l.refund_from_supplier end as refund_from_supplier,
       case when p.ok then public.line_cost(l) end as cost,
       case when p.ok then public.line_profit(l) end as profit,
       case when p.ok then public.line_supplier_payable(l) end as payable
from public.booking_lines l
cross join (select public.can_see_profit() as ok,
                   current_user not in ('anon', 'authenticated') or public.is_team() as visible) p
where p.visible;
revoke all on public.v_booking_money from public, anon, authenticated;
grant select on public.v_booking_money to authenticated, service_role;

-- ============================================================ money views: same columns and rules as before
create or replace view public.v_case_money with (security_invoker = true) as
select c.id as case_id,
       coalesce(l.billed, 0) as billed,
       coalesce(r.received, 0) as received,
       coalesce(l.billed, 0) - coalesce(r.received, 0) as due,
       case when public.can_see_profit() then coalesce(l.payable, 0) end as supplier_payable,
       case when public.can_see_profit() then coalesce(sp.paid, 0) end as supplier_paid,
       case when public.can_see_profit() then coalesce(l.payable, 0) - coalesce(sp.paid, 0) end as supplier_due,
       coalesce(l.sale, 0) as sale,
       case when public.can_see_profit() then coalesce(l.commission, 0) end as commission,
       case when public.can_see_profit() then coalesce(e.expenses, 0) end as expenses,
       case when public.can_see_profit() then coalesce(l.profit, 0) - coalesce(e.expenses, 0) end as profit,
       case when public.can_see_profit() and coalesce(l.sale, 0) > 0
            then round((coalesce(l.profit, 0) - coalesce(e.expenses, 0)) / l.sale * 100, 1) end as margin
from public.cases c
left join lateral (
  select sum(x.billed) as billed, sum(x.sale) as sale, sum(x.payable) as payable,
         sum(case when x.status = 'cancelled' then 0 else x.commission_amount end) as commission, sum(x.profit) as profit
  from public.v_booking_money x where x.case_id = c.id) l on true
left join lateral (select sum(p.amount) as received from public.payments p where p.case_id = c.id and p.direction = 'in') r on true
left join lateral (select sum(a.amount) as paid from public.payment_allocations a where a.case_id = c.id) sp on true
left join lateral (select sum(x.amount) as expenses from public.expenses x where x.case_id = c.id) e on true;

create or replace view public.v_line_money with (security_invoker = true) as
select l.id as line_id, l.case_id, l.billed, l.sale, l.cost, l.profit,
       case when public.can_see_profit() and l.sale <> 0 then round(l.profit / l.sale * 100, 1) end as margin
from public.v_booking_money l;

create or replace view public.v_case_supplier_money with (security_invoker = true) as
select l.case_id, l.supplier_id, s.name as supplier_name,
       case when public.can_see_profit() then sum(l.payable) end as payable,
       case when public.can_see_profit() then coalesce((
         select sum(a.amount) from public.payment_allocations a join public.payments p on p.id = a.payment_id
         where a.case_id = l.case_id and p.supplier_id = l.supplier_id), 0) end as paid,
       min(l.supplier_due_date) filter (where l.has_payable) as due_date
from public.v_booking_money l join public.suppliers s on s.id = l.supplier_id
group by l.case_id, l.supplier_id, s.name;

-- ============================================================ boss-only functions that work out cost and profit
-- Each one refuses anyone but the boss before it reads anything (need_profit / is_boss), and the boss sees every row,
-- so running them with owner rights returns exactly what they returned before.
alter function public.dashboard_money(date, date) security definer;
alter function public.dashboard_trend(integer) security definer;
alter function public.report_pnl(date, date, text, uuid, uuid, uuid) security definer;
alter function public.report_sales(date, date, text, uuid, uuid, uuid) security definer;
alter function public.cancel_case(uuid, text) security definer;

-- ============================================================ staff actions that need the cost without seeing it
-- Copies a booking with its prices. The app prepares the details (return legs, a fresh visa form).
create function public.duplicate_booking(p_line uuid, p_details jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare src public.booking_lines; new_id uuid;
begin
  select * into src from public.booking_lines where id = p_line;
  if src.id is null or not public.can_see_case(src.case_id) then return null; end if;
  insert into public.booking_lines (case_id, service, supplier_id, status, traveller_ids, supplier_cost, selling_price,
                                    commission_type, commission_value, gst, notes, details, sort, pricing_state)
  values (src.case_id, src.service, src.supplier_id, 'pending', src.traveller_ids, src.supplier_cost, src.selling_price,
          src.commission_type, src.commission_value, src.gst, src.notes, coalesce(p_details, '{}'::jsonb), src.sort + 1, src.pricing_state)
  returning id into new_id;
  return new_id;
end $$;

-- Cancels a booking and records the refunds. A supplier refund above the cost is refused without saying what the cost is
-- (the app words it, with the amount only for those who may see it).
create function public.cancel_booking(p_line uuid, p_reason text, p_charge numeric, p_refund_client numeric, p_refund_supplier numeric)
returns boolean language plpgsql security definer set search_path = public as $$
declare src public.booking_lines;
begin
  select * into src from public.booking_lines where id = p_line for update;
  if src.id is null or not public.can_see_case(src.case_id) then return false; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'cancel_needs_reason' using errcode = 'P0001'; end if;
  if least(p_charge, p_refund_client, p_refund_supplier) < 0 then raise exception 'cancel_negative_amount' using errcode = 'P0001'; end if;
  if p_refund_client > src.selling_price + src.gst + 0.009 then raise exception 'cancel_client_refund_too_high' using errcode = 'P0001'; end if;
  if p_refund_supplier > src.supplier_cost + 0.009 then raise exception 'cancel_supplier_refund_too_high' using errcode = 'P0001'; end if;
  update public.booking_lines set status = 'cancelled', cancel_reason = trim(p_reason), cancellation_charge = coalesce(p_charge, 0),
    refund_to_client = coalesce(p_refund_client, 0), refund_from_supplier = coalesce(p_refund_supplier, 0) where id = p_line;
  return true;
end $$;

-- ============================================================ visa steps: merged in one statement, so two people never undo each other
-- Runs as the person clicking: row-level security decides whether they may change the booking. Empty answer = nothing changed.
create function public.update_visa_details(p_line uuid, p_patch jsonb) returns uuid
language sql security invoker set search_path = public as $$
  update public.booking_lines set details = coalesce(details, '{}'::jsonb) || coalesce(p_patch, '{}'::jsonb)
  where id = p_line and service = 'visa' returning id
$$;

-- ============================================================ case list by ids
-- The ids travel in the request body, not the web address, so the list is never cut short however many cases match.
-- Runs as the person asking (row-level security applies).
create function public.cases_by_ids(p_ids uuid[]) returns setof public.cases
language sql stable security invoker set search_path = public as $$
  select * from public.cases where id = any(p_ids)
$$;

revoke all on function public.duplicate_booking(uuid, jsonb) from public, anon;
revoke all on function public.cancel_booking(uuid, text, numeric, numeric, numeric) from public, anon;
revoke all on function public.update_visa_details(uuid, jsonb) from public, anon;
revoke all on function public.cases_by_ids(uuid[]) from public, anon;
grant execute on function public.duplicate_booking(uuid, jsonb), public.cancel_booking(uuid, text, numeric, numeric, numeric),
  public.update_visa_details(uuid, jsonb), public.cases_by_ids(uuid[]) to authenticated, service_role;

-- ============================================================ the lock itself
revoke select on public.booking_lines from anon, authenticated;
grant select (id, case_id, service, supplier_id, status, reference, traveller_ids, selling_price, gst, payment_due_date,
  supplier_due_date, notes, details, visible_to_client, service_date, summary, search_refs, cancelled_at, cancel_reason,
  refund_to_client, sort, created_by, created_at, updated_at, pricing_state, import_id)
  on public.booking_lines to authenticated;
