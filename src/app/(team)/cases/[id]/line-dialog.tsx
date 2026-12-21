"use client";
import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Field, ServiceIcon, cx } from "@/components/ui";
import { Dialog, More, Toggle, useAction } from "@/components/client";
import { SupplierPicker } from "@/components/pickers";
import { SupplierQuickForm } from "@/components/forms/supplier-quick";
import { BookingPriceFields } from "@/components/forms/booking-price-fields";
import { TicketPick } from "@/components/forms/ticket-pick";
import { useApp } from "@/components/shell/shell";
import { updateCase } from "@/actions/cases";
import { saveLine } from "@/actions/bookings";
import { DEFAULT_KIND, SERVICES, SERVICE_LABEL, type Service } from "@/lib/constants";
import { lineProblem, withoutEmptyFlightLegs } from "@/lib/validate";
import { amount, commissionOf, lineProfit, moneyProblem } from "@/lib/money";
import type { Pax } from "@/components/flight-pax";
import { inr } from "@/lib/format";
import type { Line, Trip } from "./booking-types";

// ---------------------------------------------------------------- add / edit
type Ticket = { passenger: string; number: string; customer_id?: string; name_as_issued?: string; source?: string };

const VISA_CHECKLIST = [
  "Passport (valid 6+ months, 2 blank pages)", "Recent photo, white background", "Confirmed return flight tickets", "Hotel booking",
  "Bank statement, last 6 months", "Income tax returns, last 2 years", "Leave letter or business proof", "Travel insurance",
].join("\n");

function blankDetails(s: Service): Record<string, unknown> {
  if (s === "visa") return { visa_type: "Tourist", mode: "e-Visa", entry: "Single", application_status: "Documents pending", documents: VISA_CHECKLIST };
  return {};
}

// two states of the form are the same when these are; an emptied box counts as never filled
const filledIn = (o: unknown) => JSON.stringify(o, (_, v) => (v === "" || v === null ? undefined : v));
const formKey = (supplierId: string | undefined, money: unknown, notes: string, visible: boolean, go: string, back: string) =>
  filledIn([supplierId ?? "none", money, { notes, go, back }, visible]);

export function LineDialog({ open, onClose, caseId, line, service: initService, travellers, trip }: {
  open: boolean; onClose: () => void; caseId: string; line?: Line; service?: Service; travellers: Pax[]; trip: Trip;
}) {
  const { me } = useApp();
  const { run, pending } = useAction();
  const [service, setService] = useState<Service>("flight");
  const [supplier, setSupplier] = useState<{ id: string; label: string; raw?: { default_commission: number } } | null>(null);
  const [addSup, setAddSup] = useState<string | null>(null);
  const [reference, setReference] = useState("");
  const [trav, setTrav] = useState<string[]>([]);
  const [d, setD] = useState<Record<string, unknown>>({});
  const [m, setM] = useState({ supplier_cost: "", selling_price: "", commission_type: "amount" as "amount" | "percent", commission_value: "", gst: "", payment_due_date: "", supplier_due_date: "" });
  const [notes, setNotes] = useState("");
  const [visible, setVisible] = useState(true);
  const [tried, setTried] = useState(false);   // show "what's missing" only after a save attempt
  // the ticket, voucher, policy or visa form picked in the form: uploaded onto the booking when it is saved
  const [file, setFile] = useState<File | null>(null);
  const [fileErr, setFileErr] = useState("");
  // a return journey often has its own ticket (owner, 2026-12-02): picked here too, both go on the same booking
  const [ret, setRet] = useState<File | null>(null);
  const [retErr, setRetErr] = useState("");
  // flight, rail and bus ask when the client travels (owner, 2026-11-28): saved as the case's From and To dates, which
  // feed Departures, web check-in alerts and the dashboard. Nothing else about the journey is typed in.
  const [go, setGo] = useState("");
  const [back, setBack] = useState("");

  // what the form opened with, to know whether closing would lose anything
  const [opened, setOpened] = useState<{ form: string; details: string } | null>(null);

  // reset only when the dialog opens or a different booking is opened: a background refresh must never wipe what was typed
  useEffect(() => {
    if (!open) return;
    const s = line?.service ?? initService ?? "flight";
    const details = line ? line.details ?? {} : blankDetails(s);
    const money: typeof m = line ? {
      supplier_cost: String(line.supplier_cost ?? ""), selling_price: String(line.selling_price ?? ""), commission_type: line.commission_type,
      commission_value: String(line.commission_value ?? ""), gst: String(line.gst ?? ""), payment_due_date: line.payment_due_date ?? "", supplier_due_date: line.supplier_due_date ?? "",
    } : { supplier_cost: "", selling_price: "", commission_type: "amount", commission_value: "", gst: "", payment_due_date: "", supplier_due_date: "" };
    const start = trip.start ?? "", end = trip.end ?? "";
    setService(s);
    setSupplier(line?.supplier ? { id: line.supplier.id, label: line.supplier.name } : null);
    setReference(line?.reference ?? ""); setTrav(line ? line.traveller_ids : travellers.map((t) => t.id));
    setD(details); setM(money);
    setNotes(line?.notes ?? ""); setVisible(line ? line.visible_to_client : true);
    setGo(start); setBack(end);
    setOpened({ form: formKey(line?.supplier?.id, money, line?.notes ?? "", line ? line.visible_to_client : true, start, end), details: filledIn(details) });
    setAddSup(null);
    setTried(false);
    setFile(null); setFileErr(""); setRet(null); setRetErr("");
  }, [open, line?.id, initService]); // eslint-disable-line react-hooks/exhaustive-deps -- see above: not when the booking, travellers or dates refresh

  // choosing another service with nothing filled in is not a change
  const dirty = !!opened && (formKey(supplier?.id, m, notes, visible, go, back) !== opened.form
    || filledIn(d) !== (line ? opened.details : filledIn(blankDetails(service))) || !!file || !!ret || addSup !== null);
  const num = amount;
  const isCancelled = line?.status === "cancelled";
  const moneyNow = {
    status: isCancelled ? "cancelled" : "active", selling_price: m.selling_price, supplier_cost: m.supplier_cost,
    commission_type: m.commission_type, commission_value: m.commission_value, base_fare: service === "flight" ? (d.base_fare as number) : null,
    refund_to_client: line?.refund_to_client, refund_from_supplier: line?.refund_from_supplier,
  };
  const commission = isCancelled ? 0 : commissionOf(moneyNow);
  const profit = lineProfit(moneyNow);
  const margin = num(m.selling_price) ? Math.round((profit / num(m.selling_price)) * 1000) / 10 : null;
  const nights = useMemo(() => {
    if (service !== "hotel" || !d.check_in || !d.check_out) return null;
    return Math.round((Date.parse(String(d.check_out)) - Date.parse(String(d.check_in))) / 86400000);
  }, [service, d.check_in, d.check_out]);

  // a ticket belongs to a person (customer_id); older tickets without one are matched by name
  const tickets = (d.tickets as Ticket[]) ?? [];

  const visaPerPerson = service === "visa" && !line && trav.length > 1;
  // check before sending, and say exactly what is missing
  // the same checks the server runs: an unreadable amount is refused, an empty one means "not priced yet"
  const travels = ["flight", "rail", "bus"].includes(service) && !isCancelled;
  const problem = (travels && !go ? "Enter the travel date (it is on the ticket)." : null)
    ?? (travels && back && back < go ? "The return date can't be before the travel date." : null)
    ?? lineProblem(service, d)
    ?? moneyProblem(service === "visa" ? "Our cost" : "Supplier cost", m.supplier_cost)
    ?? moneyProblem(service === "visa" ? "Charge to client" : "Selling price", m.selling_price)
    ?? moneyProblem("Commission", m.commission_value) ?? moneyProblem("GST", m.gst) ?? moneyProblem("Base fare", d.base_fare);
  const unpriced = !m.selling_price.trim() && !m.supplier_cost.trim();
  // a booking with its ticket attached is booked; without one it waits as Pending (a visa is decided by its own steps)
  const saveStatus = service === "visa" ? "pending"
    : line ? (line.status === "pending" && (file || ret) ? "confirmed" : line.status)
    : file || ret ? "confirmed" : "pending";
  const picked = [file, travels ? ret : null].filter((f): f is File => !!f);
  const uploadTo = async (lineId: string, f: File) => {
    const fd = new FormData();
    fd.append("target", "line"); fd.append("case_id", caseId); fd.append("line_id", lineId); fd.append("kind", DEFAULT_KIND[service]); fd.append("file", f);
    const r = await fetch("/api/upload", { method: "POST", body: fd });
    if (r.ok) return null;
    const j = await r.json().catch(() => ({}));
    return (j as { error?: string }).error || "The file could not be uploaded.";
  };
  const save = () => {
    setTried(true);
    if (problem) return;
    return run(
      async () => {
        if (travels && (go !== (trip.start ?? "") || back !== (trip.end ?? ""))) {
          const t = await updateCase(caseId, { travel_start: go, travel_end: back || null });
          if (!t.ok) return t;
        }
        const r = visaPerPerson ? await saveVisaPerPerson() : await saveLine({
        id: line?.id, case_id: caseId, service, supplier_id: supplier?.id ?? null, status: saveStatus, reference, traveller_ids: trav,
        supplier_cost: m.supplier_cost, selling_price: m.selling_price, commission_type: m.commission_type, commission_value: m.commission_value,
        gst: m.gst, payment_due_date: m.payment_due_date || null, supplier_due_date: line ? m.supplier_due_date || null : undefined, notes,
        details: service === "hotel" && nights !== null ? { ...d, nights }
          // a ticket stays only while its passenger is on the booking (unticking someone removes their ticket too)
          : withoutEmptyFlightLegs(service, tickets.length ? { ...d, tickets: tickets.filter((t) => !t.customer_id || trav.includes(t.customer_id)) } : d),
        visible_to_client: visible,
      });
        if (!r.ok || !picked.length) return r;
        const ids = "ids" in r && Array.isArray(r.ids) ? r.ids : r.data?.id ? [r.data.id] : [];
        for (const id of ids) {
          for (const f of picked) {
            const err = await uploadTo(id, f);
            if (err) return { ok: false as const, error: `The booking is saved, but ${f.name} was not uploaded: ${err} Drop it on the booking card.` };
          }
        }
        return { ...r, message: `${r.message ?? "Booking saved"}. ${picked.map((f) => f.name).join(" and ")} attached${saveStatus === "confirmed" && !line ? "; marked Confirmed" : ""}.` };
      },
      { then: () => onClose() },
    );
  };
  // a visa is decided per person, so make one file per traveller
  async function saveVisaPerPerson() {
    const ids: string[] = [];
    for (const id of trav) {
      const r = await saveLine({
        case_id: caseId, service, supplier_id: supplier?.id ?? null, status: "pending", reference, traveller_ids: [id],
        supplier_cost: m.supplier_cost, selling_price: m.selling_price, commission_type: m.commission_type, commission_value: m.commission_value,
        gst: m.gst, payment_due_date: m.payment_due_date || null, notes, details: d, visible_to_client: visible,
      });
      if (!r.ok) return r;
      if (r.data?.id) ids.push(r.data.id);
    }
    return { ok: true as const, ids, data: undefined as { id: string } | undefined, message: `${trav.length} visa files created, one per traveller` };
  }

  const isVisa = service === "visa";
  return (
    <Dialog open={open} onClose={onClose} wide dirty={dirty} title={line ? `Edit ${SERVICE_LABEL[service].toLowerCase()} booking` : `Add ${SERVICE_LABEL[service].toLowerCase()} booking`}
      footer={(close) => <><Button onClick={close}>Cancel</Button><Button variant="primary" disabled={pending} onClick={save}>{line ? "Save booking" : "Add booking"}</Button></>}>
      <div className="space-y-4">
        {!line && (
          <div className="flex flex-wrap gap-1.5">
            {SERVICES.map((s) => (
              <button key={s} type="button" onClick={() => { setService(s); setD(blankDetails(s)); }}
                className={cx("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px]", s === service ? "border-coral bg-coral-soft text-coral-dark" : "border-line text-muted")}>
                <ServiceIcon service={s} />{SERVICE_LABEL[s]}
              </button>
            ))}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Supplier">
            {addSup !== null ? (
              <div className="rounded-lg border border-dashed border-line p-3">
                <SupplierQuickForm initialName={addSup} service={service} onCreated={(s) => { setSupplier({ id: s.id, label: s.name }); setAddSup(null); }} />
                <button type="button" className="mt-2 text-xs link" onClick={() => setAddSup(null)}>Pick an existing supplier</button>
              </div>
            ) : (
              <SupplierPicker value={supplier} service={service}
                onChange={(o) => { setSupplier(o); if (o?.raw?.default_commission && !m.commission_value) setM((x) => ({ ...x, commission_type: "percent", commission_value: String(o.raw.default_commission) })); }}
                footer={(q, close) => <button type="button" className="w-full rounded px-2 py-1.5 text-left text-sm link" onClick={() => { setAddSup(q); close(); }}>+ Quick add supplier{q ? ` “${q}”` : ""}</button>} />
            )}
          </Field>
          <Field label={isVisa ? "Visa form or visa copy" : "Upload ticket"} hint={file ? undefined : isVisa ? "Optional: the filled form now, or the visa later" : line ? "Adds a file to this booking" : "Attaching the ticket, voucher or policy marks the booking Confirmed"}>
            <TicketPick file={file} onPick={(x, err) => { setFile(x); setFileErr(err); }} />
            {fileErr && <p className="mt-1 text-xs text-red-700">{fileErr}</p>}
            {line && line.status === "pending" && file && <p className="mt-1 text-xs text-emerald-700">Saving marks this booking Confirmed.</p>}
          </Field>
        </div>

        {travels && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Travel date" required hint={tried && !go ? undefined : "From the ticket. Saved as the case's travel date."}>
              <input type="date" className={cx("field", tried && !go && "!border-red-400")} value={go} onChange={(e) => setGo(e.target.value)} />
              {tried && !go && <span role="alert" className="mt-1 block text-xs font-medium text-red-600">Enter the travel date.</span>}
            </Field>
            <Field label="Return date" hint="Leave empty for a one-way trip">
              <input type="date" className="field" min={go || undefined} value={back} onChange={(e) => setBack(e.target.value)} />
            </Field>
            <div className="sm:col-span-2">
              <Field label="Return ticket" hint="Optional: only if the return journey has its own ticket">
                <TicketPick file={ret} onPick={(x, err) => { setRet(x); setRetErr(err); }} />
                {retErr && <p className="mt-1 text-xs text-red-700">{retErr}</p>}
              </Field>
            </div>
          </div>
        )}
        {/* no traveller picker (owner, 2026-11-18): a booking is for everyone on the case; a visa is still one file each */}
        {visaPerPerson && <p className="rounded-lg bg-sky-50 px-3 py-2 text-[13px] text-sky-900">We&apos;ll make {trav.length} visa files, one for each traveller on the case, because each visa is approved separately.</p>}
        <div className="rounded-lg border border-line p-3">
          <BookingPriceFields visa={isVisa} perPerson={visaPerPerson} showCommission={me.can_see_profit}
            keepCost={!me.can_see_profit && !!line} price={m} onChange={(value) => setM((prev) => ({ ...prev, ...value }))} />
          {/* below the price boxes, so they don't jump up under the cursor when it goes away */}
          {unpriced && !isCancelled && (
            <p className="mt-3 rounded-lg bg-sky-50 px-3 py-2 text-[13px] text-sky-900">No prices entered yet. That is fine to save; the booking is marked “not priced” until someone enters them (enter 0 if it really is free).</p>
          )}
          {!supplier && num(m.supplier_cost) > 0 && addSup === null && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">Who do we pay this {inr(num(m.supplier_cost))} to? Choose the supplier at the top, so it shows in what we owe.</p>
          )}
          {me.can_see_profit && (
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 rounded-lg bg-gray-50 px-3 py-2 text-[13px]">
              {!isVisa && !isCancelled && <span>Commission <b className="tabular">{inr(commission)}</b></span>}
              {isCancelled && <span className="text-red-700">Cancelled: profit is (selling price − refund to client) − (supplier cost − refund from supplier). Commission doesn&apos;t count.</span>}
              <span>{isCancelled ? "Profit after cancellation" : "Profit"} <b className={cx("tabular", profit < 0 ? "text-red-600" : "text-emerald-700")}>{inr(visaPerPerson ? profit * trav.length : profit)}</b></span>
              {margin !== null && <span>Margin <b className="tabular">{margin}%</b></span>}
              {profit < 0 && <Badge tone="red">Loss</Badge>}
              <span className="text-muted">Client pays {visaPerPerson
                ? `${inr((num(m.selling_price) + num(m.gst)) * trav.length)} (${trav.length} × ${inr(num(m.selling_price) + num(m.gst))})`
                : inr(num(m.selling_price) + num(m.gst))}</span>
            </div>
          )}
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <Field label="Client payment due date" hint="Left empty: a week before the trip starts (today if that is sooner), or 3 days from today if the case has no travel date. The payment reminder uses it."><input className="field" type="date" value={m.payment_due_date} onChange={(e) => setM({ ...m, payment_due_date: e.target.value })} /></Field>
            {line && <Field label="Supplier payment due" hint="Set from the supplier's payment terms (a wallet supplier is paid from the wallet when the case is confirmed)"><input className="field" type="date" value={m.supplier_due_date} onChange={(e) => setM({ ...m, supplier_due_date: e.target.value })} /></Field>}
          </div>
        </div>

        {tried && problem && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] font-medium text-red-700">{problem}</p>
        )}
        <More>
          <div className="space-y-3">
            <Field label="Notes" hint="Internal; not shown to the client"><textarea className="field min-h-16" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
            {!line && <Toggle checked={visible} onChange={setVisible} label="Visible to client" />}
          </div>
        </More>
      </div>
    </Dialog>
  );
}
