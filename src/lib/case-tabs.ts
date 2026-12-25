// The case list's tabs (owner, 2026-12-25): cases still being followed up are kept apart from the booked ones.
// A tab is a value of the list's ?status=, so links, search and the Excel export all understand it.

/** Not booked yet: somebody still has to chase the client or make the booking. */
export const FOLLOW_UP_STAGES = ["enquiry", "quoted", "confirmed"];

export const CASE_TABS = [
  { value: "followup", label: "Follow-up" }, { value: "booked", label: "Booked" }, { value: "open", label: "All open" },
  { value: "completed", label: "Completed" }, { value: "all", label: "All cases" },
] as const;
export type CaseTab = (typeof CASE_TABS)[number]["value"];

/** What the list shows when the address names no stage. */
export function shownStatus(sp: Record<string, string | undefined>): string {
  if (sp.status) return sp.status;
  // a search looks through every case; the dashboard's active cases include a completed one whose trip is still ahead
  if (sp.q || sp.quick === "active" || sp.box) return "all";
  // any other filter opened from a link covers follow-up and booked cases together
  if (sp.quick || sp.service || sp.date || sp.staff || sp.work || sp.customer) return "open";
  return "followup";
}

/** The tab a stage is listed under. A cancelled case has no tab of its own. */
export function tabOf(status: string): CaseTab {
  if (FOLLOW_UP_STAGES.includes(status)) return "followup";
  return CASE_TABS.find((t) => t.value === status)?.value ?? "all";
}
