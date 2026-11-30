-- Website activity from maxtravel.in: Max AI chats, enquiries, unfinished checkouts
-- and payments, and booking updates, grouped per visitor.
-- Isolated by design: these tables are new. Existing customers, cases, bookings,
-- invoices and payments are never inserted, updated or deleted by this feature.
-- A visitor may be *linked* to an existing customer by matching phone or email (read only).

create table public.website_visitors (
  id uuid primary key default gen_random_uuid(),
  source_environment text not null check (source_environment in ('test','live')),
  visitor_key text not null check (visitor_key ~ '^v_[0-9a-f]{24}$'),
  name text check (name is null or length(name) <= 120),
  email text check (email is null or length(email) <= 254),
  phone text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  email_verified boolean not null default false,
  phone_verified boolean not null default false,
  signed_in boolean not null default false,
  -- Set when this visitor was merged into another (same person, other browser/account).
  merged_into uuid references public.website_visitors(id) on delete cascade,
  matched_customer_id uuid,  -- no foreign key: never locks or touches public.customers
  status text not null default 'NEW' check (status in ('NEW','FOLLOWING_UP','DONE')),
  assigned_to uuid,  -- no foreign key: never locks or touches public.profiles
  internal_note text not null default '' check (length(internal_note) <= 2000),
  last_kind text,
  first_seen_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (source_environment, visitor_key)
);
create index website_visitors_recent on public.website_visitors (source_environment, last_activity_at desc);
create index website_visitors_email on public.website_visitors (source_environment, lower(email)) where email is not null;
create index website_visitors_phone on public.website_visitors (source_environment, phone) where phone is not null;

-- Latest snapshot per (environment, kind, subject). Older revisions never overwrite newer ones.
create table public.website_activity (
  id uuid primary key default gen_random_uuid(),
  source_environment text not null check (source_environment in ('test','live')),
  visitor_id uuid not null references public.website_visitors(id) on delete cascade,
  kind text not null check (kind in ('chat','enquiry','checkout_abandoned','payment_incomplete','booking')),
  subject_id text not null check (length(subject_id) between 1 and 200),
  revision integer not null check (revision > 0),
  occurred_at timestamptz not null,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  received_at timestamptz not null default now(),
  unique (source_environment, kind, subject_id)
);
create index website_activity_visitor on public.website_activity (visitor_id, occurred_at desc);

-- Every received event ID, so retries are idempotent and a changed body is a conflict.
create table private.website_activity_events (
  event_id uuid primary key,
  body_hash text not null check (body_hash ~ '^[0-9a-f]{64}$'),
  activity_id uuid not null references public.website_activity(id) on delete cascade,
  source_environment text not null,
  received_at timestamptz not null default now()
);

alter table public.website_visitors enable row level security;
alter table public.website_activity enable row level security;
alter table private.website_activity_events enable row level security;
revoke all on public.website_visitors, public.website_activity from public, anon, authenticated, service_role;
revoke all on private.website_activity_events from public, anon, authenticated, service_role;

-- Team members read visitors directly (no money in this table).
create policy website_visitors_read on public.website_visitors for select to authenticated
  using (merged_into is null and public.is_team() and not exists(select 1 from public.profiles where id = auth.uid() and must_change_password));
grant select on public.website_visitors to authenticated;

-- Activity is read through a function so amounts are shown only to those who see finance.
create function public.website_activity_feed(p_visitor uuid) returns setof jsonb
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_team() or exists(select 1 from public.profiles where id = auth.uid() and must_change_password) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
    select jsonb_build_object('id', a.id, 'kind', a.kind, 'subjectId', a.subject_id, 'revision', a.revision,
      'occurredAt', a.occurred_at, 'receivedAt', a.received_at,
      'data', case when public.can_see_profit() then a.data
                   else a.data - 'totalMinor' - 'reviewedTotalMinor' - 'refunds' end)
    from public.website_activity a where a.visitor_id = p_visitor
    order by a.occurred_at desc limit 200;
end $$;
revoke all on function public.website_activity_feed(uuid) from public, anon;
grant execute on function public.website_activity_feed(uuid) to authenticated;

-- Staff follow-up: status, assignee and a note. Optimistic version check.
create function public.update_website_visitor(p_id uuid, p_version integer, p_status text, p_assigned uuid, p_note text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare v public.website_visitors;
begin
  if not public.is_team() or exists(select 1 from public.profiles where id = auth.uid() and must_change_password) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_status not in ('NEW','FOLLOWING_UP','DONE') or length(coalesce(p_note,'')) > 2000 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_assigned is not null and not exists(select 1 from public.profiles where id = p_assigned and role in ('boss','staff') and active) then
    raise exception 'invalid assignee' using errcode = '22023';
  end if;
  update public.website_visitors set status = p_status, assigned_to = p_assigned, internal_note = coalesce(p_note,''),
    version = version + 1, updated_at = now()
  where id = p_id and version = p_version and merged_into is null returning * into v;
  if v.id is null then raise exception 'changed' using errcode = '40001'; end if;
  return jsonb_build_object('id', v.id, 'version', v.version);
end $$;
revoke all on function public.update_website_visitor(uuid, integer, text, uuid, text) from public, anon;
grant execute on function public.update_website_visitor(uuid, integer, text, uuid, text) to authenticated;

-- Match an existing customer by phone (last 10 digits) or email. Read only.
create function private.website_customer_match(p_email text, p_phone text) returns uuid
language sql stable security definer set search_path = public, pg_temp as $$
  select c.id from public.customers c
  where (p_phone is not null and right(regexp_replace(coalesce(c.mobile,''), '\D', '', 'g'), 10) = right(regexp_replace(p_phone, '\D', '', 'g'), 10)
         and length(regexp_replace(coalesce(c.mobile,''), '\D', '', 'g')) >= 10)
     or (p_email is not null and lower(c.email) = lower(p_email))
  order by (p_phone is not null and right(regexp_replace(coalesce(c.mobile,''), '\D', '', 'g'), 10) = right(regexp_replace(p_phone, '\D', '', 'g'), 10)) desc, c.created_at
  limit 1
$$;
revoke all on function private.website_customer_match(text, text) from public, anon, authenticated, service_role;

-- The signed HTTP receiver is the only caller (service role). Validated again in TypeScript.
create function public.receive_website_activity(p_event jsonb, p_body_hash text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  env text := p_event->>'environment';
  ev uuid := (p_event->>'eventId')::uuid;
  c jsonb := coalesce(p_event->'contact', 'null'::jsonb);
  c_email text; c_phone text; c_name text;
  vkey text := p_event->'visitor'->>'id';
  occurred timestamptz := (p_event->>'occurredAt')::timestamptz;
  rev integer := (p_event->>'revision')::integer;
  prior private.website_activity_events;
  visitor public.website_visitors;
  keyed public.website_visitors;
  other public.website_visitors;
  act uuid;
begin
  if p_event->>'schemaVersion' is distinct from '1' or env not in ('test','live') or p_body_hash !~ '^[0-9a-f]{64}$'
     or p_event->>'kind' not in ('chat','enquiry','checkout_abandoned','payment_incomplete','booking')
     or jsonb_typeof(p_event->'data') is distinct from 'object' or rev is null or rev < 1 then
    raise exception 'invalid event' using errcode = '22023';
  end if;
  select * into prior from private.website_activity_events where event_id = ev;
  if prior.event_id is not null then
    if prior.body_hash <> p_body_hash then raise exception 'event changed' using errcode = '23505'; end if;
    return jsonb_build_object('accepted', true, 'receiver', 'safar', 'eventId', ev, 'recordId', prior.activity_id, 'environment', env);
  end if;
  if jsonb_typeof(c) = 'object' then
    c_email := nullif(lower(trim(c->>'email')), ''); c_phone := nullif(c->>'phone', ''); c_name := nullif(trim(c->>'name'), '');
  end if;

  -- One timeline per person: the browser/account key, followed through any merge,
  -- then the earliest visitor who shared the same email or phone.
  select * into keyed from public.website_visitors where source_environment = env and visitor_key = vkey for update;
  if keyed.merged_into is not null then
    select * into keyed from public.website_visitors where id = keyed.merged_into for update;
  end if;
  if c_email is not null then
    select * into visitor from public.website_visitors where source_environment = env and merged_into is null and lower(email) = c_email
      and id is distinct from keyed.id order by created_at limit 1 for update;
  end if;
  if visitor.id is null and c_phone is not null then
    select * into visitor from public.website_visitors where source_environment = env and merged_into is null and phone = c_phone
      and id is distinct from keyed.id order by created_at limit 1 for update;
  end if;
  if visitor.id is not null and keyed.id is not null then
    -- The same person on two browsers or before/after sign-in: move the newer timeline into the older one.
    if keyed.created_at < visitor.created_at then
      other := visitor; visitor := keyed; keyed := other;
    end if;
    update public.website_activity set visitor_id = visitor.id where visitor_id = keyed.id;
    update public.website_visitors set merged_into = visitor.id, updated_at = now() where id = keyed.id or merged_into = keyed.id;
    update public.website_visitors set
      name = coalesce(name, keyed.name), email = coalesce(email, keyed.email), phone = coalesce(phone, keyed.phone),
      email_verified = email_verified or keyed.email_verified, phone_verified = phone_verified or keyed.phone_verified,
      signed_in = signed_in or keyed.signed_in, matched_customer_id = coalesce(matched_customer_id, keyed.matched_customer_id),
      first_seen_at = least(first_seen_at, keyed.first_seen_at), last_activity_at = greatest(last_activity_at, keyed.last_activity_at),
      internal_note = case when keyed.internal_note = '' then internal_note when internal_note = '' then keyed.internal_note
                           else left(internal_note || E'\n' || keyed.internal_note, 2000) end
    where id = visitor.id returning * into visitor;
  elsif visitor.id is not null then
    -- Remember this browser/account key so its later events without contact details land here too.
    insert into public.website_visitors (source_environment, visitor_key, merged_into, first_seen_at, last_activity_at)
    values (env, vkey, visitor.id, occurred, occurred) on conflict (source_environment, visitor_key) do nothing;
  else
    visitor := keyed;
  end if;
  if visitor.id is null then
    insert into public.website_visitors (source_environment, visitor_key, first_seen_at, last_activity_at)
    values (env, vkey, occurred, occurred) returning * into visitor;
  end if;
  update public.website_visitors set
    name = coalesce(c_name, name), email = coalesce(c_email, email), phone = coalesce(c_phone, phone),
    email_verified = email_verified or coalesce((c->>'emailVerified')::boolean, false) and c_email is not null,
    phone_verified = phone_verified or coalesce((c->>'phoneVerified')::boolean, false) and c_phone is not null,
    signed_in = signed_in or coalesce((p_event->'visitor'->>'signedIn')::boolean, false),
    matched_customer_id = coalesce(matched_customer_id, private.website_customer_match(coalesce(c_email, email), coalesce(c_phone, phone))),
    first_seen_at = least(first_seen_at, occurred),
    last_activity_at = greatest(last_activity_at, occurred),
    last_kind = case when occurred >= last_activity_at then p_event->>'kind' else last_kind end,
    -- New activity on a finished follow-up reopens it.
    status = case when status = 'DONE' and occurred > updated_at then 'NEW' else status end,
    updated_at = now()
  where id = visitor.id;

  insert into public.website_activity (source_environment, visitor_id, kind, subject_id, revision, occurred_at, data)
  values (env, visitor.id, p_event->>'kind', p_event->>'subjectId', rev, occurred, p_event->'data')
  on conflict (source_environment, kind, subject_id) do update set
    revision = excluded.revision, occurred_at = excluded.occurred_at, data = excluded.data, visitor_id = excluded.visitor_id, received_at = now()
    where public.website_activity.revision < excluded.revision
  returning id into act;
  if act is null then
    select id into act from public.website_activity where source_environment = env and kind = p_event->>'kind' and subject_id = p_event->>'subjectId';
  end if;
  insert into private.website_activity_events (event_id, body_hash, activity_id, source_environment) values (ev, p_body_hash, act, env);
  return jsonb_build_object('accepted', true, 'receiver', 'safar', 'eventId', ev, 'recordId', act, 'environment', env);
end $$;
revoke all on function public.receive_website_activity(jsonb, text) from public, anon, authenticated;
grant execute on function public.receive_website_activity(jsonb, text) to service_role;

-- List view: newest activity first, optional status/kind/search filters, with counts per kind.
create function public.website_visitor_list(p_env text, p_status text, p_kind text, p_search text, p_limit integer, p_offset integer)
returns table(total bigint, visitor jsonb)
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare q text := nullif(trim(coalesce(p_search, '')), '');
begin
  if not public.is_team() or exists(select 1 from public.profiles where id = auth.uid() and must_change_password) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  with filtered as (
    select v.* from public.website_visitors v
    where v.source_environment = coalesce(p_env, 'live') and v.merged_into is null
      and (p_status is null or v.status = p_status)
      and (p_kind is null or exists(select 1 from public.website_activity a where a.visitor_id = v.id and a.kind = p_kind))
      and (q is null or v.name ilike '%' || q || '%' or v.email ilike '%' || q || '%' or v.phone like '%' || regexp_replace(q, '\D', '', 'g') || '%')
  )
  select count(*) over (), jsonb_build_object(
    'id', f.id, 'name', f.name, 'email', f.email, 'phone', f.phone, 'emailVerified', f.email_verified, 'phoneVerified', f.phone_verified,
    'signedIn', f.signed_in, 'status', f.status, 'assignedTo', f.assigned_to, 'lastKind', f.last_kind, 'lastActivityAt', f.last_activity_at,
    'firstSeenAt', f.first_seen_at, 'matchedCustomerId', f.matched_customer_id,
    'kinds', (select coalesce(jsonb_object_agg(k.kind, k.n), '{}'::jsonb) from (select a.kind, count(*) n from public.website_activity a where a.visitor_id = f.id group by a.kind) k))
  from filtered f order by f.last_activity_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end $$;
revoke all on function public.website_visitor_list(text, text, text, text, integer, integer) from public, anon;
grant execute on function public.website_visitor_list(text, text, text, text, integer, integer) to authenticated;
