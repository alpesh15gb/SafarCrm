begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(8);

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
reset role;
select is((select actor from public.activity_log where entity = 'booking_line' and case_id = '00000000-0000-0000-0000-0000001200ca' order by created_at desc limit 1),
  '00000000-0000-0000-0000-0000000120a1'::uuid, 'the change log records the staff member who made the change');

select * from finish();
rollback;
