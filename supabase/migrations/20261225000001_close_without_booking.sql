-- A case with no booking can be closed (owner, 2026-12-25: MAX-1213, an enquiry that went nowhere, would not close).
-- Since 2026-11-18 complete_case refused such a case outright and the way out was Cancel, which only the boss may do.
-- Enquiries whose booking was never made are closed the same way every week, so an empty one now closes too:
-- "no booking was added" is a loose end, listed in the Close window and kept in the notes and history with the remark.
-- Closing without any reason (dragging a card on the board) still stops and says what is open. A case never completes
-- by itself without a booking (private.case_finish_items is unchanged).
do $$
declare
  def text := pg_get_functiondef('public.complete_case(uuid, text)'::regprocedure);
  p_old text := $x$if not exists (select 1 from public.booking_lines where case_id = p_case and status <> 'cancelled') then
    raise exception 'no_booking: a case with no booking cannot be completed; cancel it instead' using errcode = 'P0001';
  end if;
  $x$;
begin
  if position(p_old in def) = 0 then
    raise exception 'complete_case does not look as expected; not changed';
  end if;
  execute replace(def, p_old, '');
end $$;

do $$
declare
  def text := pg_get_functiondef('private.case_readiness(uuid)'::regprocedure);
  p_old text := $x$  select count(*) into n from public.booking_lines where case_id = p_case and status = 'pending';$x$;
  p_new text := $x$  if not exists (select 1 from public.booking_lines where case_id = p_case and status <> 'cancelled') then
    loose := loose || jsonb_build_object('code', 'no_booking', 'count', 1, 'text', 'no booking was added');
  end if;
$x$;
begin
  if (length(def) - length(replace(def, p_old, ''))) <> length(p_old) then
    raise exception 'case_readiness does not look as expected; not changed';
  end if;
  execute replace(def, p_old, p_new || p_old);
end $$;
