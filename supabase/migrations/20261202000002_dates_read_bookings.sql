-- Departures, hotel/visa dates, trip end and the upcoming report read the bookings table again (2026-12-02).
-- 20261128000001 pointed them at v_operational_bookings because staff could not read bookings then; 20261202000001
-- gave bookings back to the team, so the detour is no longer needed. The view only returns rows to a logged-in team
-- member, which left these empty whenever nobody was logged in (the database tests, and any background job).
do $$
declare fn regprocedure;
begin
  foreach fn in array array[
    'public.departures(date,date)'::regprocedure,
    'public.service_dates(date,date)'::regprocedure,
    'public.case_trip_end(uuid)'::regprocedure,
    'public.report_upcoming(date,date,text,uuid,uuid,uuid)'::regprocedure
  ] loop
    execute replace(pg_get_functiondef(fn), 'public.v_operational_bookings', 'public.booking_lines');
  end loop;
end $$;
