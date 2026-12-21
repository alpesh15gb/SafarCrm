import { inr } from "./format.ts";

type Match = string | string[];                       // every text listed must be in the database's message
type Message = string | ((msg: string) => string);    // fixed wording, or worked out from the message

/** Database errors in the office's words. Checked from the top: the first match wins, so a narrower match (row-level
 *  security on tasks) must stand above the wider one (any row-level security). */
export const FRIENDLY: [Match, Message][] = [
  [["row-level security", "tasks"], "This task belongs to someone else. Ask them or the boss to change it."],
  ["row-level security", "You don't have permission to do that."],
  [["violates foreign key", "restrict"], "This record is in use and can't be deleted."],
  ["violates foreign key", "This record is linked to other records and can't be deleted."],
  ["cancel_needs_reason", "Please give a reason for cancelling."],
  ["deleting this receipt", "Delete the refund first: removing this receipt would leave more refunded than the client paid."],
  ["refund_exceeds_received", (msg) => `You can refund at most ${inr(Number(msg.match(/only ([\d.]+)/)?.[1] ?? 0))}, which is what the client has paid on this case. For a goodwill payment above that, add it as a case expense with a note.`],
  ["trip_dates_order", "The trip can't end before it starts. Check the travel dates."],
  ["corporate_not_passenger", "A company can pay for a trip but can't be a traveller. Add the employees who travel instead."],
  ["traveller_not_on_case", "Add the person to the case's travellers first, then to the booking."],
  ["sector_arrival_date", (msg) => `Check the flight dates: ${msg.split("sector_arrival_date:")[1]?.trim() ?? "the arrival date doesn't fit the departure date"}.`],
  ["sector_timezone", "One of the airports has an unknown time zone. Clear it or pick the airport again."],
  ["sector_chronology", (msg) => `Check the flight times. ${msg.split("sector_chronology:")[1]?.trim() ?? "Arrival must be after departure."}`],
  ["invalid_amount", (msg) => `That amount isn't a number${msg.match(/"([^"]*)"/) ? `: “${msg.match(/"([^"]*)"/)![1]}”` : ""}. Use digits, e.g. 12500.`],
  ["cancel_blocked_confirmed", "This case has confirmed bookings. Cancel each one on the Bookings tab first, so refunds and supplier charges are recorded. Then cancel the case."],
  ["cancel_blocked_supplier_paid", "A supplier has already been paid on this case. Cancel each booking on the Bookings tab first and enter what the supplier refunds. Then cancel the case."],
  ["no_booking:", "This case has no booking, so there is nothing to complete. Add the booking, or cancel the case if the client is not going ahead."],
  ["override_not_permitted", "Required work is still open (blocking tasks, ticket imports or documents). Only the boss can complete a case past that."],
  ["override_needs_reason", "Give a reason for completing with open items."],
  ["case_completion_direct", "Use Completed from the case page so open items are checked."],
  ["waiting_needs_reason", "Waiting needs a reason and a follow-up date and time."],
  ["relink_needs_reason", "This task is already linked to another case. Give a reason to move it."],
  ["import_version_conflict", "Someone else saved this import after you opened it. Reload to see their changes; your edits are kept on screen."],
  ["import_not_reviewable", "This import can't be changed in its current state."],
  ["import_incomplete", (msg) => `Not ready to confirm: ${msg.split("import_incomplete:")[1]?.trim() ?? "some required fields are empty"}.`],
  ["unpublished_file", "This file is waiting for the boss to publish it, so it can't be shared yet."],
  ["task_already_linked", "This task is already linked to a case. Open it, or move the task to another case."],
  ["supplier_change_paid", "This supplier has already been paid for this booking. Record a refund from them on the Payments tab first, or ask the boss to remove the payment, then change the supplier."],
  ["case_cancel_direct", "Use “Cancel case…” in the ⋯ menu, so bookings and refunds are checked and a reason is saved."],
  ["case_new_closed", "A new case starts open; complete or cancel it from the case page."],
  ["supplier_money_profit_only", "Supplier payments are for the boss and staff who may see profit."],
  ["allocation_sign", "A payment and the amounts put against cases must both be payments, or both be refunds."],
  ["allocation_over_payment", "The amounts put against cases add up to more than the payment."],
  ["advance_nothing_to_use", "There is no advance left with this supplier, or nothing is owed to them on this case."],
  ["doc_type_locked", "This document has a number saved, so only the boss can change its type."],
  ["case_has_money", "This case has payments, expenses or an invoice, so it can't be deleted. Cancel the case instead; to really delete it, remove the payments and expenses and cancel its invoices first."],
  ["file_locked", "Only the boss can change what this file is linked to."],
  ["task_required_locked", "Only the boss or whoever created this task can change whether it is required."],
  ["star_boss_only", "Only the boss can star a case."],
  ["invoice_nothing_to_bill", "Nothing to invoice: every priced booking on this case is already on an invoice, or no booking has a selling price yet. To change an invoice, cancel it and issue a new one."],
  ["invoice_case_cancelled", "This case is cancelled, so it can't be invoiced."],
  ["invoice_cancel_reason", "Say why the invoice is being cancelled."],
  ["task_title_required", "Say what needs doing."],
  ["case_title_required", "Give the case a title."],
  ["case_customer_required", "Pick who the trip is for (the paying customer)."],
  ["duplicate_unresolved", "This ticket matches a booking already in the CRM. Use that booking, or give a reason why it is a separate trip."],
  ["reissue_needs_new_ticket", "A reissue needs at least one new ticket number. If the tickets are the same, choose Update instead."],
  ["no_ticket_number_ack", "The document shows no ticket number. Tick that the ticket is issued anyway, or set the status to Pending."],
  ["comparison_required", "This booking already has tickets. Review the field-by-field comparison and tick that you checked it."],
  ["cancel_client_refund_too_high", "The refund to the client is more than the booking's price. Check the amount."],
  ["cancel_supplier_refund_too_high", "The refund from the supplier is more than what this booking cost. Check the amount."],
  ["cancel_negative_amount", "Refunds and charges can't be negative."],
];

/** The office's wording for an error, or the message itself when there is none. */
export function friendly(msg: string): string {
  const hit = FRIENDLY.find(([match]) => [match].flat().every((part) => msg.includes(part)));
  if (!hit) return msg;
  return typeof hit[1] === "string" ? hit[1] : hit[1](msg);
}

/** The text of anything thrown (an Error, or the database client's plain object), in the office's words. */
export function friendlyError(e: unknown): string {
  return friendly(e && typeof e === "object" && "message" in e ? String((e as { message: unknown }).message) : String(e));
}
