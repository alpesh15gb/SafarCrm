-- Staff add and edit bookings again, with their prices (owner, 2026-12-02: "all staff can edit existing cases").
-- 20261128000001 shared every case and customer with staff but made bookings owner-only, so staff could not add a
-- flight, attach its ticket through the booking form, or enter prices. Bookings go back to the team; the rest of that
-- change stays: payments, expenses, invoices, money accounts and the activity history remain the owner's, and
-- deleting a booking or case is still owner-only. Every booking change is recorded with who made it (activity log).
-- Supplier cost and commission stay out of staff screens (the app hides them, as before the 28 Nov change).
alter policy lines_select on public.booking_lines using (public.can_see_case(case_id));
alter policy lines_insert on public.booking_lines with check (public.can_see_case(case_id));
alter policy lines_update on public.booking_lines using (public.can_see_case(case_id)) with check (public.can_see_case(case_id));

-- the New case form's prices are kept for staff too (the 28 Nov wrapper dropped everything but the service)
create or replace function public.create_case(p jsonb, p_travellers uuid[] default '{}', p_request_key text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_team() then raise exception 'Not allowed' using errcode = '42501'; end if;
  return private.create_case(p, p_travellers, p_request_key);
end $$;
revoke all on function public.create_case(jsonb, uuid[], text) from public, anon;
grant execute on function public.create_case(jsonb, uuid[], text) to authenticated, service_role;
