"use server";
import { createClient } from "@/lib/supabase/server";
import { fail, getMe, type ActionResult } from "@/lib/auth";
import { lineProblem } from "@/lib/validate";
import { bookingAmountProblem, moneyProblem, parseMoney, strictAmount, type BookingPrice } from "@/lib/money";
import type { Service } from "@/lib/constants";
import { todayIST } from "@/lib/format";

/** When no client payment date is given: a week before the service, never earlier than today (3 days from now if the service has no date).
 *  Without a due date the "collect payment" reminder would never run. */
function defaultClientDue(serviceDate: string | null): string {
  if (!serviceDate) return todayIST(3);
  const d = new Date(`${serviceDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 7);
  const weekBefore = d.toISOString().slice(0, 10);
  return weekBefore < todayIST() ? todayIST() : weekBefore;
}

type Amount = number | string | null | undefined;

export type LineInput = BookingPrice<Amount> & {
  id?: string;
  case_id: string;
  service: string;
  supplier_id: string | null;
  status: string;
  reference?: string | null;
  traveller_ids: string[];
  payment_due_date?: string | null;
  supplier_due_date?: string | null;
  notes?: string | null;
  details: Record<string, unknown>;
  visible_to_client?: boolean;
};

const n = strictAmount;
// row-level security hides a row it blocks instead of failing, so "no row came back" must never be reported as saved
const CANT_CHANGE = "You can't change this booking. Reload the page; it may have been deleted.";

export async function saveLine(input: LineInput): Promise<ActionResult<{ id: string }>> {
  try {
    const problem = lineProblem(input.service as Service, input.details ?? {}) ?? bookingAmountProblem(input, input.details?.base_fare);
    if (problem) return { ok: false, error: problem };
    const me = await getMe();
    // staff who may not see profit never see the saved cost or commission: on an edit, an empty cost means "keep it"
    const keepCost = !!input.id && !me?.can_see_profit && parseMoney(input.supplier_cost).kind !== "value";
    const hasSale = parseMoney(input.selling_price).kind === "value", hasCost = keepCost || parseMoney(input.supplier_cost).kind === "value";
    // a selling price with no cost would be saved as cost ₹0 and show 100% profit; ask instead of guessing
    if (hasSale && !hasCost && input.status !== "cancelled") return { ok: false, error: "Enter the supplier cost as well (type 0 if there is none), so the profit is right." };
    const priced = hasSale || hasCost;
    const sb = await createClient();
    const { data: caseBefore } = await sb.from("cases").select("status, travel_start").eq("id", input.case_id).maybeSingle();
    // a confirmed booking can move the case to Booked, or complete it: say so
    const moved = async () => {
      const { data: c } = await sb.from("cases").select("status, max_id").eq("id", input.case_id).maybeSingle();
      if (!c || !caseBefore || c.status === caseBefore.status) return "";
      return c.status === "completed" ? `. ${c.max_id} is complete: booked and fully paid.` : `. ${c.max_id} moved to ${c.status.charAt(0).toUpperCase()}${c.status.slice(1)}.`;
    };
    const row: Record<string, unknown> = {
      case_id: input.case_id,
      service: input.service,
      supplier_id: input.supplier_id || null,
      status: input.status === "cancelled" ? undefined : input.status,
      reference: input.reference?.trim() || null,
      traveller_ids: input.traveller_ids,
      supplier_cost: n(input.supplier_cost),
      selling_price: n(input.selling_price),
      commission_type: input.commission_type,
      commission_value: n(input.commission_value),
      gst: n(input.gst),
      payment_due_date: input.payment_due_date || null,
      notes: input.notes?.trim() || null,
      details: input.details,
      // a booking nobody has priced yet (both prices left empty) is flagged, so it isn't mistaken for a free one
      pricing_state: priced ? "entered" : "not_entered",
    };
    if (keepCost) delete row.supplier_cost;
    if (!me?.can_see_profit) { delete row.commission_type; delete row.commission_value; }   // commission is set by those who see profit
    if (input.supplier_due_date !== undefined) row.supplier_due_date = input.supplier_due_date || null;
    if (input.visible_to_client !== undefined && !input.id) row.visible_to_client = input.visible_to_client;
    if (row.status === undefined) delete row.status;
    // a priced booking with no client due date gets one, so the collection reminder can run
    const needsDue = !input.payment_due_date && input.status !== "cancelled" && Number(row.selling_price ?? 0) > 0;
    const fillDue = async (id: string, serviceDate: string | null) => {
      if (!needsDue) return "";
      const due = defaultClientDue(serviceDate);
      const { error } = await sb.from("booking_lines").update({ payment_due_date: due }).eq("id", id);
      return error ? "" : `. Client payment due set to ${due.split("-").reverse().join("-")}`;
    };
    if (input.id) {
      const { data, error } = await sb.from("booking_lines").update(row).eq("id", input.id).select("id, service_date").maybeSingle();
      if (error) throw error;
      if (!data) return { ok: false, error: CANT_CHANGE };
      const note = await fillDue(input.id, (data.service_date as string | null) ?? caseBefore?.travel_start ?? null);
      return { ok: true, data: { id: input.id }, message: `Booking saved${note}${await moved()}` };
    }
    const { data, error } = await sb.from("booking_lines").insert(row).select("id, service_date").single();
    if (error) throw error;
    const note = await fillDue(data.id, (data.service_date as string | null) ?? caseBefore?.travel_start ?? null);
    return { ok: true, data: { id: data.id }, message: `Booking added${note}${await moved()}` };
  } catch (e) {
    return fail(e);
  }
}

/** Duplicate a line (e.g. for the return trip). Flight sectors are reversed. */
export async function duplicateLine(id: string): Promise<ActionResult<{ id: string }>> {
  try {
    const sb = await createClient();
    const { data: l, error } = await sb.from("booking_lines").select("service, details").eq("id", id).single();
    if (error) throw error;
    const d = { ...(l.details ?? {}) } as Record<string, unknown>;
    if (l.service === "flight" && Array.isArray(d.sectors)) {
      d.sectors = [...(d.sectors as Record<string, string>[])].reverse().map((s) => ({ ...s, from: s.to, to: s.from, date: "", flight_no: "", dep: "", arr: "", arr_date: "", dep_tz: s.arr_tz ?? "", arr_tz: s.dep_tz ?? "" }));
      d.pnr = ""; d.tickets = []; d.trip_type = "one-way";
    }
    // a visa is per person: copy country/type/checklist, clear everything specific to the old application
    if (l.service === "visa") {
      Object.assign(d, {
        application_status: "Documents pending", application_no: "", visa_number: "", appointment_date: "", appointment_time: "", applied_on: "",
        expected_by: "", valid_from: "", valid_to: "", refusal_reason: "", passport_with_us: false, passport_received_on: "", passport_returned_on: "",
        checklist: Array.isArray(d.checklist) ? (d.checklist as { item: string }[]).map((c) => ({ item: c.item, done: false })) : d.checklist,
      });
    }
    if (["rail", "bus"].includes(l.service)) { Object.assign(d, { from: d.to, to: d.from, date: "", pnr: "", ticket_no: "", seats: "" }); }
    // the database copies the prices, so staff can duplicate a booking without their login ever reading the cost
    const { data: newId, error: ie } = await sb.rpc("duplicate_booking", { p_line: id, p_details: d });
    if (ie) throw ie;
    if (!newId) return { ok: false, error: CANT_CHANGE };
    return { ok: true, data: { id: newId as string }, message: l.service === "visa" ? "New visa file created. Change the traveller if it is for someone else." : "Line duplicated. Fill in the new dates." };
  } catch (e) {
    return fail(e);
  }
}

export async function cancelLine(id: string, v: { reason: string; cancellation_charge: Amount; refund_to_client: Amount; refund_from_supplier: Amount }): Promise<ActionResult> {
  try {
    if (!v.reason?.trim()) return { ok: false, error: "Give a reason for cancelling." };
    const bad = moneyProblem("Cancellation charge", v.cancellation_charge) ?? moneyProblem("Refund to client", v.refund_to_client) ?? moneyProblem("Refund from supplier", v.refund_from_supplier);
    if (bad) return { ok: false, error: bad };
    const sb = await createClient();
    // a refund can never be more than what was charged: a slipped digit here would invent profit or debt. The supplier
    // cost comes back empty for staff; the database checks the supplier refund against it for everyone.
    const [{ data: line }, { data: cost }] = await Promise.all([
      sb.from("booking_lines").select("selling_price, gst").eq("id", id).maybeSingle(),
      sb.from("v_booking_money").select("supplier_cost").eq("id", id).maybeSingle(),
    ]);
    if (!line) return { ok: false, error: "That booking could not be found." };
    const paidByClient = Number(line.selling_price) + Number(line.gst);
    if (n(v.refund_to_client) > paidByClient + 0.009) return { ok: false, error: `The refund to the client (₹${n(v.refund_to_client)}) is more than the booking's price (₹${paidByClient}). Check the amount.` };
    if (cost?.supplier_cost != null && n(v.refund_from_supplier) > Number(cost.supplier_cost) + 0.009) return { ok: false, error: `The refund from the supplier (₹${n(v.refund_from_supplier)}) is more than the supplier cost (₹${Number(cost.supplier_cost)}). Check the amount.` };
    if (n(v.refund_to_client) < 0 || n(v.refund_from_supplier) < 0 || n(v.cancellation_charge) < 0) return { ok: false, error: "Refunds and charges can't be negative." };
    const { data: done, error } = await sb.rpc("cancel_booking", {
      p_line: id, p_reason: v.reason.trim(), p_charge: n(v.cancellation_charge),
      p_refund_client: n(v.refund_to_client), p_refund_supplier: n(v.refund_from_supplier),
    });
    if (error) throw error;
    if (!done) return { ok: false, error: CANT_CHANGE };
    return { ok: true, message: "Booking cancelled. P&L updated." };
  } catch (e) {
    return fail(e);
  }
}

export async function reinstateLine(id: string): Promise<ActionResult> {
  try {
    const sb = await createClient();
    const { data, error } = await sb.from("booking_lines").update({ status: "pending", cancel_reason: null, cancellation_charge: 0, refund_to_client: 0, refund_from_supplier: 0 }).eq("id", id).select("id");
    if (error) throw error;
    if (!data?.length) return { ok: false, error: CANT_CHANGE };
    return { ok: true, message: "Booking reinstated" };
  } catch (e) {
    return fail(e);
  }
}

/** One click on a Pending booking once it is booked (no need to open the form). Says when the case moves on. */
export async function confirmLine(id: string): Promise<ActionResult> {
  try {
    const sb = await createClient();
    if ((await getMe())?.role === "staff") {
      const { data, error } = await sb.rpc("confirm_operational_booking", { p_line: id });
      if (error) throw error;
      return data ? { ok: true, message: "Booking confirmed" } : { ok: false, error: "This booking is no longer pending. Reload the page." };
    }
    const { data: before } = await sb.from("booking_lines").select("case:cases!inner(status)").eq("id", id).maybeSingle();
    const was = (before?.case as unknown as { status: string } | undefined)?.status;
    const { data: l, error } = await sb.from("booking_lines").update({ status: "confirmed" }).eq("id", id).eq("status", "pending")
      .select("case:cases!inner(id)").maybeSingle();
    if (error) throw error;
    if (!l) {
      const { data: current } = await sb.from("booking_lines").select("status").eq("id", id).maybeSingle();
      if (current?.status === "confirmed") return { ok: true, message: "Booking already confirmed" };
      return { ok: false, error: "This booking is no longer pending. Reload the page." };
    }
    const { data: c } = await sb.from("cases").select("status, max_id").eq("id", (l.case as unknown as { id: string }).id).maybeSingle();
    const tail = !c || c.status === was ? "" : c.status === "completed" ? `. ${c.max_id} is complete: booked and fully paid.` : c?.status === "booked" ? `. ${c.max_id} is Booked.` : "";
    return { ok: true, message: `Booking confirmed${tail}` };
  } catch (e) {
    return fail(e);
  }
}

export async function setLineVisible(id: string, visible: boolean): Promise<ActionResult> {
  try {
    const sb = await createClient();
    const { data, error } = await sb.from("booking_lines").update({ visible_to_client: visible }).eq("id", id).select("id");
    if (error) throw error;
    if (!data?.length) return { ok: false, error: CANT_CHANGE };
    return { ok: true, message: visible ? "Visible to client" : "Hidden from client" };
  } catch (e) {
    return fail(e);
  }
}

export async function deleteLine(id: string): Promise<ActionResult> {
  try {
    const sb = await createClient();
    const { data, error } = await sb.from("booking_lines").delete().eq("id", id).select("id");
    if (error) throw error;
    if (!data?.length) return { ok: false, error: "Only the boss can delete. Cancel the booking instead." };
    return { ok: true, message: "Booking deleted" };
  } catch (e) {
    return fail(e);
  }
}

/** One-click visa steps: merge a few fields into the visa line's details. */
export async function updateVisa(id: string, patch: Record<string, unknown>, message?: string): Promise<ActionResult> {
  try {
    const sb = await createClient();
    // merged inside the database in one statement, so two people working on the same visa never undo each other
    const { data, error } = await sb.rpc("update_visa_details", { p_line: id, p_patch: patch });
    if (error) throw error;
    if (!data) return { ok: false, error: "This visa can't be changed: it may have been deleted, or it is not a visa booking. Reload the page." };
    return { ok: true, message: message ?? "Visa updated" };
  } catch (e) {
    return fail(e);
  }
}
