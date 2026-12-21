import "server-only";
import { createClient } from "./supabase/server";
import { allRows } from "./supabase/all-rows";
import { activeCaseIds } from "./queries";
import { todayIST } from "./format";
import { caseOverview, type OverviewCase, type OverviewLine } from "./case-overview";

/** Loads the dashboard's Running cases figures. The case list calls the same loader for ?box=…, so a number on the
 *  dashboard and the list it opens are always the same cases. Reads through row-level security: staff see theirs.
 *  The dashboard passes what it is already loading (the active cases, this week's departures), so nothing is read twice. */
export async function loadCaseOverview(given: { activeIds?: Promise<string[]>; departures?: PromiseLike<{ case_id: string; service: string }[]> } = {}) {
  const sb = await createClient();
  const weekDepartures = given.departures ?? sb.rpc("departures", { p_from: todayIST(), p_to: todayIST(7) }).then(({ data }) => (data ?? []) as { case_id: string; service: string }[]);
  const activeIds = await (given.activeIds ?? activeCaseIds());
  // ids go in small batches to keep each request short
  const now = new Date().toISOString();
  const chunks = Array.from({ length: Math.ceil(activeIds.length / 150) }, (_, i) => activeIds.slice(i * 150, i * 150 + 150));
  const [lines, cases, checkins, deps] = await Promise.all([
    Promise.all(chunks.map((ids) => sb.from("v_operational_bookings").select("case_id, service, status, visa_status:details->>application_status").in("case_id", ids))),
    Promise.all(chunks.map((ids) => sb.from("cases").select("id, created_at, travel_start").in("id", ids))),
    // web check-in alerts whose window has opened and that nobody has ticked off yet
    allRows<{ case_id: string }>(() => sb.from("tasks").select("case_id").like("auto_key", "webcheckin:%").neq("status", "done").lte("due_at", now).order("id")),
    weekDepartures,
  ]);
  return caseOverview(activeIds, lines.flatMap((b) => (b.data ?? []) as OverviewLine[]), {
    flyingThisWeek: deps.filter((d) => d.service === "flight").map((d) => d.case_id),
    checkinDue: checkins.map((t) => t.case_id),
    cases: cases.flatMap((b) => (b.data ?? []) as OverviewCase[]),
  });
}
