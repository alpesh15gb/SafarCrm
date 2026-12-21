begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(35);

-- owner, 2026-12-02: every staff member works on every case, bookings and prices included; money records stay the owner's
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-0000-0000-0000000120b1', 'boss@staff-bookings.test', '{"role":"boss","full_name":"Test Owner"}'),
  ('00000000-0000-0000-0000-0000000120a1', 'staff@staff-bookings.test', '{"role":"staff","full_name":"Test Staff"}');
insert into public.customers (id, first_name, mobile) values ('00000000-0000-0000-0000-0000001200c1', 'Shared Customer', '+919000120001');
-- a case created by and assigned to the owner, not the staff member
insert into public.cases (id, customer_id, title, assigned_to, created_by, status) values
  ('00000000-0000-0000-0000-0000001200ca', '00000000-0000-0000-0000-0000001200c1', 'Owner case', '00000000-0000-0000-0000-0000000120b1', '00000000-0000-0000-0000-0000000120b1', 'enquiry');
insert into public.payments (case_id, direction, amount, mode, pay_date) values
  ('00000000-0000-0000-0000-0000001200ca', 'in', 500, 'cash', current_date);

set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000120a1","role":"authenticated"}';
select is((select count(*) from public.cases where id = '00000000-0000-0000-0000-0000001200ca'), 1::bigint, 'staff see a case they did not create');
select lives_ok($$ insert into public.booking_lines (case_id, service, status, traveller_ids, details, supplier_cost, selling_price)
  values ('00000000-0000-0000-0000-0000001200ca', 'flight', 'pending', '{}', '{}', 9000, 10000) $$, 'staff add a booking with prices');
select is((select selling_price from public.booking_lines where case_id = '00000000-0000-0000-0000-0000001200ca'), 10000::numeric, 'staff read the booking back');
update public.booking_lines set selling_price = 10500 where case_id = '00000000-0000-0000-0000-0000001200ca';
select is((select selling_price from public.booking_lines where case_id = '00000000-0000-0000-0000-0000001200ca'), 10500::numeric, 'staff edit the booking');
select is((select count(*) from public.payments where case_id = '00000000-0000-0000-0000-0000001200ca'), 0::bigint, 'payments stay owner-only');
-- a document for a customer the staff member was never assigned: saved and read back in one step, as the upload does
select lives_ok($$ insert into public.customer_documents (customer_id, doc_type, storage_path, file_name, mime, size)
  values ('00000000-0000-0000-0000-0000001200c1', 'Passport', 'customers/test/p.pdf', 'p.pdf', 'application/pdf', 10) returning id $$,
  'staff upload a document for any customer');
select is((select count(*) from public.customer_documents where customer_id = '00000000-0000-0000-0000-0000001200c1'), 1::bigint, 'staff see that document in the list');

-- review, 2026-12-21: staff enter the supplier cost but can never read it back, by any route
select throws_ok($$ select supplier_cost from public.booking_lines $$, '42501', null, 'staff cannot read supplier cost');
select throws_ok($$ select commission_type, commission_value, commission_amount from public.booking_lines $$, '42501', null, 'staff cannot read commission');
select throws_ok($$ select refund_from_supplier, cancellation_charge from public.booking_lines $$, '42501', null, 'staff cannot read supplier refunds or charges');
select throws_ok($$ select * from public.booking_lines $$, '42501', null, 'staff cannot read whole booking rows');
select throws_ok($$ select id from public.booking_lines where supplier_cost > 0 $$, '42501', null, 'staff cannot search by supplier cost');
select throws_ok($$ select public.line_cost(l) from public.booking_lines l $$, '42501', null, 'staff cannot work the cost out with a helper');
select throws_ok($$ update public.booking_lines set selling_price = supplier_cost $$, '42501', null, 'staff cannot copy the cost into a field they can read');
select results_eq($$ select supplier_cost, commission_amount, cost, profit, payable, billed from public.v_booking_money where case_id = '00000000-0000-0000-0000-0000001200ca' $$,
  $$ values (null::numeric(12,2), null::numeric(12,2), null::numeric, null::numeric, null::numeric, 10500::numeric) $$, 'the money view gives staff the billed amount and no cost');
select results_eq($$ select billed, received, due, supplier_payable, profit from public.v_case_money where case_id = '00000000-0000-0000-0000-0000001200ca' $$,
  $$ values (10500::numeric, 0::numeric, 10500::numeric, null::numeric, null::numeric) $$, 'case money for staff is what it was before');
select throws_ok($$ select public.dashboard_money(current_date, current_date) $$, null, null, 'the owner money report still refuses staff');
select throws_ok($$ select * from public.report_pnl(current_date, current_date) $$, null, null, 'profit and loss still refuses staff');
select throws_ok($$ select public.cancel_case('00000000-0000-0000-0000-0000001200ca', 'x') $$, '42501', null, 'cancelling a case still refuses staff');
select lives_ok($$ update public.booking_lines set supplier_cost = 9100 where case_id = '00000000-0000-0000-0000-0000001200ca' $$, 'staff change the supplier cost without reading it');
-- the pages staff open still work
select lives_ok($$ select * from public.dashboard_case_ids() $$, 'staff dashboard cases');
select lives_ok($$ select * from public.departures(current_date, current_date + 7) $$, 'staff departures');
select lives_ok($$ select public.case_finish_items('00000000-0000-0000-0000-0000001200ca'), public.case_readiness('00000000-0000-0000-0000-0000001200ca'), public.case_open_items('00000000-0000-0000-0000-0000001200ca') $$, 'staff case checks');
select lives_ok($$ select * from public.global_search('Owner') $$, 'staff search');
select is((select count(*) from public.cases_by_ids(array['00000000-0000-0000-0000-0000001200ca']::uuid[])), 1::bigint, 'cases by ids');
-- copy, visa steps and cancelling work for staff, with the cost handled inside the database
select isnt(public.duplicate_booking((select id from public.booking_lines where case_id = '00000000-0000-0000-0000-0000001200ca'), '{"copied":true}'), null, 'staff duplicate a booking');
insert into public.booking_lines (id, case_id, service, details) values ('00000000-0000-0000-0000-0000001200f1', '00000000-0000-0000-0000-0000001200ca', 'visa', '{"country":"UAE","application_status":"Documents pending"}');
select public.update_visa_details('00000000-0000-0000-0000-0000001200f1', '{"application_status":"Applied"}');
select is((select details ->> 'country' || '/' || (details ->> 'application_status') from public.booking_lines where id = '00000000-0000-0000-0000-0000001200f1'), 'UAE/Applied', 'a visa step keeps the other details');
select is(public.update_visa_details((select id from public.booking_lines where details ? 'copied'), '{"x":1}'), null, 'a visa step on another service changes nothing');
select throws_ok($$ select public.cancel_booking((select id from public.booking_lines where details ? 'copied'), 'Client dropped', 0, 0, 9200) $$, 'P0001', 'cancel_supplier_refund_too_high', 'a supplier refund above the cost is refused without showing the cost');
select ok(public.cancel_booking((select id from public.booking_lines where details ? 'copied'), 'Client dropped', 100, 0, 9000), 'staff cancel a booking');

-- the owner reads the same figures as before
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000120b1","role":"authenticated"}';
select results_eq($$ select m.supplier_cost, m.cost, m.profit from public.v_booking_money m join public.booking_lines l using (id) where l.details = '{}' and m.case_id = '00000000-0000-0000-0000-0000001200ca' $$,
  $$ values (9100::numeric(12,2), 9100::numeric, 1400::numeric) $$, 'the owner reads supplier cost and profit');
select is((select profit from public.v_case_money where case_id = '00000000-0000-0000-0000-0000001200ca'), 11800::numeric, 'the owner sees the case profit, the cancelled copy included');
select lives_ok($$ select public.dashboard_money(current_date - 1, current_date + 1), (select count(*) from public.report_pnl(current_date - 1, current_date + 1)), (select count(*) from public.report_sales(current_date - 1, current_date + 1)), (select count(*) from public.dashboard_trend(6)) $$, 'the owner reports run');

-- a client login sees no booking money at all
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000120ff","role":"authenticated"}';
select is((select count(*) from public.v_booking_money), 0::bigint, 'someone outside the team sees no booking money');
reset role;
select is((select actor from public.activity_log where entity = 'booking_line' and case_id = '00000000-0000-0000-0000-0000001200ca' order by created_at desc limit 1),
  '00000000-0000-0000-0000-0000000120a1'::uuid, 'the change log records the staff member who made the change');

select * from finish();
rollback;
