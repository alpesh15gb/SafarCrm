-- Website activity from maxtravel.in: idempotent receipt, newest revision wins, one timeline per
-- person, existing-customer link, and amounts only for the owner. Synthetic data. Rolled back.
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(12);

create temp table r (k text primary key, v text);
grant all on r to authenticated;

insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-0000-0000-0000000007b1', 'boss@web.local',  '{"role":"boss","full_name":"Web Boss"}'),
  ('00000000-0000-0000-0000-0000000007a1', 'staff@web.local', '{"role":"staff","full_name":"Web Staff"}');
insert into public.customers (id, customer_type, first_name, last_name, mobile, email) values
  ('00000000-0000-0000-0000-00000007c001', 'individual', 'Existing', 'Customer', '+919000007001', 'existing@web.local');

-- The signed receiver calls this as the service role.
select ok((public.receive_website_activity(
  '{"schemaVersion":1,"environment":"live","eventId":"00000000-0000-4000-8000-000000000701","kind":"chat","subjectId":"conv-1","revision":1,"occurredAt":"2026-11-30T10:00:00.000Z","visitor":{"id":"v_aaaaaaaaaaaaaaaaaaaaaaaa","signedIn":false},"contact":null,"data":{"messages":[{"role":"customer","text":"Goa?","at":"2026-11-30T10:00:00.000Z"}]}}',
  repeat('a', 64)) ->> 'accepted')::boolean, 'an anonymous chat is accepted');
select is((public.receive_website_activity(
  '{"schemaVersion":1,"environment":"live","eventId":"00000000-0000-4000-8000-000000000701","kind":"chat","subjectId":"conv-1","revision":1,"occurredAt":"2026-11-30T10:00:00.000Z","visitor":{"id":"v_aaaaaaaaaaaaaaaaaaaaaaaa","signedIn":false},"contact":null,"data":{"messages":[{"role":"customer","text":"Goa?","at":"2026-11-30T10:00:00.000Z"}]}}',
  repeat('a', 64)) ->> 'eventId'), '00000000-0000-4000-8000-000000000701', 'a retried event returns the same receipt');
select throws_ok($$ select public.receive_website_activity(
  '{"schemaVersion":1,"environment":"live","eventId":"00000000-0000-4000-8000-000000000701","kind":"chat","subjectId":"conv-1","revision":1,"occurredAt":"2026-11-30T10:00:00.000Z","visitor":{"id":"v_aaaaaaaaaaaaaaaaaaaaaaaa","signedIn":false},"contact":null,"data":{}}',
  repeat('b', 64)) $$, '23505', null, 'the same event with a different body is a conflict');

select public.receive_website_activity(
  '{"schemaVersion":1,"environment":"live","eventId":"00000000-0000-4000-8000-000000000702","kind":"chat","subjectId":"conv-1","revision":3,"occurredAt":"2026-11-30T10:05:00.000Z","visitor":{"id":"v_aaaaaaaaaaaaaaaaaaaaaaaa","signedIn":false},"contact":null,"data":{"messages":[{"role":"customer","text":"Goa?","at":"2026-11-30T10:00:00.000Z"},{"role":"assistant","text":"Yes","at":"2026-11-30T10:00:01.000Z"}]}}',
  repeat('c', 64));
select public.receive_website_activity(
  '{"schemaVersion":1,"environment":"live","eventId":"00000000-0000-4000-8000-000000000703","kind":"chat","subjectId":"conv-1","revision":2,"occurredAt":"2026-11-30T10:03:00.000Z","visitor":{"id":"v_aaaaaaaaaaaaaaaaaaaaaaaa","signedIn":false},"contact":null,"data":{"messages":[]}}',
  repeat('d', 64));
select is((select jsonb_array_length(data -> 'messages') from public.website_activity where kind = 'chat' and subject_id = 'conv-1'), 2, 'a late older revision does not overwrite the newer chat');

-- The same person books after signing in on another browser, then sends an enquiry from the first one.
select public.receive_website_activity(
  '{"schemaVersion":1,"environment":"live","eventId":"00000000-0000-4000-8000-000000000704","kind":"booking","subjectId":"order-1","revision":1,"occurredAt":"2026-11-30T11:00:00.000Z","visitor":{"id":"v_bbbbbbbbbbbbbbbbbbbbbbbb","signedIn":true},"contact":{"name":"Synthetic Guest","phone":"+919000007001","emailVerified":false,"phoneVerified":true},"data":{"reference":"MT-SYN-1","status":"TICKETED","totalMinor":650000,"refunds":[]}}',
  repeat('e', 64));
select public.receive_website_activity(
  '{"schemaVersion":1,"environment":"live","eventId":"00000000-0000-4000-8000-000000000705","kind":"enquiry","subjectId":"enq-1","revision":1,"occurredAt":"2026-11-30T09:00:00.000Z","visitor":{"id":"v_aaaaaaaaaaaaaaaaaaaaaaaa","signedIn":false},"contact":{"name":"Synthetic Guest","phone":"+919000007001","emailVerified":false,"phoneVerified":false},"data":{"reference":"ME-SYN","service":"VISA","request":{}}}',
  repeat('f', 64));
select is((select count(*) from public.website_visitors where merged_into is null and source_environment = 'live')::int, 1, 'both browsers become one person');
insert into r select 'visitor', id::text from public.website_visitors where merged_into is null and source_environment = 'live';
select is((select count(*) from public.website_activity where visitor_id = (select v::uuid from r where k = 'visitor'))::int, 3, 'chat, booking and enquiry share one timeline');
select is((select matched_customer_id from public.website_visitors where id = (select v::uuid from r where k = 'visitor')), '00000000-0000-0000-0000-00000007c001'::uuid, 'the same phone links the existing customer');
select is((select count(*) from public.customers)::int, 1, 'no customer record is created');

-- Staff see the timeline without amounts; the owner sees amounts; nobody else can write activity.
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000007a1","role":"authenticated"}';
select is((select f -> 'data' ->> 'totalMinor' from public.website_activity_feed((select v::uuid from r where k = 'visitor')) f where f ->> 'kind' = 'booking'), null, 'staff do not see booking amounts');
select throws_ok($$ select public.receive_website_activity('{}'::jsonb, repeat('a', 64)) $$, '42501', null, 'signed-in staff cannot submit website events');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-0000000007b1","role":"authenticated"}';
select is((select (f -> 'data' ->> 'totalMinor')::int from public.website_activity_feed((select v::uuid from r where k = 'visitor')) f where f ->> 'kind' = 'booking'), 650000, 'the owner sees booking amounts');
select is((select (visitor -> 'kinds' ->> 'booking')::int from public.website_visitor_list('live', null, 'booking', null, 30, 0)), 1, 'the list filters by activity kind');

select * from finish();
rollback;
