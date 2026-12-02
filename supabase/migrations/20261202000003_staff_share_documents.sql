-- Every staff member works on every customer's documents (owner, 2026-12-02: "all the cases and customers should be
-- shown across all the staff"). 20261128000001 shared customers and cases with the team but left documents and ID
-- numbers on the 13 Nov "their own customers" rule, so a staff member uploading a passport for a customer (or a family
-- member) not assigned to them saved the row and then could not read it back: the upload said "failed" and the list
-- never showed it. The customer scope now means any active team member, which covers the documents list, editing a
-- document, document and ID numbers, and the customer search. Deleting a document stays with the owner, and every
-- change is still recorded with who made it (activity log).
create or replace function public.can_see_customer_row(p_id uuid, p_assigned uuid, p_created uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.active and private.session_ok() and p.role in ('boss', 'staff')
  )
$$;
