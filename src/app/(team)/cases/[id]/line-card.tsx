"use client";
import { useState } from "react";
import { Check, Copy, MoreHorizontal, Pencil, Trash2, Ban, Undo2 } from "lucide-react";
import { Badge, Button, Card, Money, ServiceIcon, StatusBadge, cx } from "@/components/ui";
import { Confirm, Menu, Toggle, useAction } from "@/components/client";
import { DropZone, FileItem, withHistory } from "@/components/files";
import { BookingDetails } from "@/components/trip-view";
import { useApp } from "@/components/shell/shell";
import { confirmLine, deleteLine, duplicateLine, reinstateLine, setLineVisible } from "@/actions/bookings";
import { DEFAULT_KIND, SERVICE_LABEL } from "@/lib/constants";
import { VisaPanel } from "@/components/visa-panel";
import { lineProblem } from "@/lib/validate";
import { cancelBreakdown } from "@/lib/money";
import { FlightPassengers, type Pax } from "@/components/flight-pax";
import { fdate, inr } from "@/lib/format";
import type { FileRow } from "./files";
import { type Line, type Cust, type Trip, type Iata, isIntl } from "./booking-types";

export function LineCard({ line: l, travellers, maxId, customer, files, onEdit, onCancel, trip, iata }: {
  line: Line; travellers: Pax[]; maxId: string; customer: Cust; files: FileRow[]; onEdit: () => void; onCancel: () => void; trip: Trip; iata: Iata;
}) {
  const { me } = useApp();
  const { run, pending } = useAction();
  const [del, setDel] = useState(false);
  const names = travellers.filter((t) => l.traveller_ids.includes(t.id)).map((t) => t.full_name);
  const cancelled = l.status === "cancelled";
  const grouped = withHistory(files);
  const profit = l.money?.profit;

  return (
    <Card pad={false} className={cx(cancelled && "bg-gray-50")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-4 py-3">
        <span className={cx("flex h-8 w-8 items-center justify-center rounded-lg", cancelled ? "bg-gray-100 text-muted" : "bg-coral-soft text-coral-dark")}><ServiceIcon service={l.service} /></span>
        <div className="min-w-0 flex-1 basis-[14rem]">
          <div className={cx("font-medium", cancelled && "line-through decoration-gray-400")}>{SERVICE_LABEL[l.service]}{l.summary && ` · ${l.summary}`}</div>
          <div className="text-xs text-muted">
            {[fdate(l.service_date), l.supplier?.name, l.reference && `Ref ${l.reference}`].filter(Boolean).join(" · ")}
          </div>
        </div>
        <Toggle checked={l.visible_to_client} disabled={me.role !== "boss" || pending} onChange={(v) => run(() => setLineVisible(l.id, v))} label={<span className="text-xs text-muted">Visible to client</span>} />
        {(l.service !== "visa" || cancelled) && <StatusBadge status={l.status} />}
        {l.service !== "visa" && l.status === "pending" && (
          <Button size="sm" variant="primary" disabled={pending} onClick={() => run(() => confirmLine(l.id))} title="It is booked: ticket or voucher issued">
            <Check className="h-3.5 w-3.5" />Mark booked
          </Button>
        )}
        <Button size="sm" onClick={onEdit}><Pencil className="h-3.5 w-3.5" />Edit</Button>
        <Menu trigger={<Button size="sm" aria-label="More" className="!px-2"><MoreHorizontal className="h-4 w-4" /></Button>}>
          <button type="button" onClick={() => run(() => duplicateLine(l.id))}><Copy className="mr-2 inline h-4 w-4" />{l.service === "visa" ? "Copy for another traveller" : "Duplicate (return trip)"}</button>
          {!cancelled && <button type="button" onClick={onCancel}><Ban className="mr-2 inline h-4 w-4" />Cancel booking</button>}
          {cancelled && <button type="button" onClick={() => run(() => reinstateLine(l.id))}><Undo2 className="mr-2 inline h-4 w-4" />Reinstate</button>}
          {me.role === "boss" && <button type="button" className="text-red-600" onClick={() => setDel(true)}><Trash2 className="mr-2 inline h-4 w-4" />Delete</button>}
        </Menu>
      </div>
      <div className="grid gap-4 p-4 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="space-y-3 text-sm">
          {!cancelled && lineProblem(l.service, l.details ?? {}) && (
            <div role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-800">
              <b>Incomplete:</b> {lineProblem(l.service, l.details ?? {})} Press Edit to fix it. Clients don&apos;t see this booking until it is complete.
            </div>
          )}
          {l.service === "visa"
            ? <VisaPanel lineId={l.id} details={l.details} travellers={travellers.filter((t) => l.traveller_ids.includes(t.id))} trip={trip} readOnly={cancelled} hasFile={files.some((x) => !x.superseded_at)} />
            : <BookingDetails service={l.service} details={l.details} />}
          {l.service === "flight" && !cancelled && (
            <FlightPassengers pax={travellers.filter((t) => l.traveller_ids.includes(t.id))} travelDate={l.service_date} international={isIntl(l.details, iata)} />
          )}
          {names.length > 0 && l.service !== "flight" && <div className="text-xs text-muted">Travellers: {names.join(", ")}</div>}
          {l.notes && <div className="whitespace-pre-wrap rounded-lg bg-gray-50 px-3 py-2 text-[13px]">{l.notes}</div>}
          {cancelled && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-[13px] text-red-800">
              <div className="font-medium">Cancelled{l.cancel_reason && `: ${l.cancel_reason}`}</div>
              {(() => {
                const b = cancelBreakdown({ ...l, base_fare: null });
                return (
                  <div className="mt-1 tabular">
                    Kept from client {inr(l.selling_price)} − {inr(l.refund_to_client)} = <b>{inr(b.kept)}</b>{me.can_see_profit && <> · Supplier keeps (charge) {inr(l.supplier_cost)} − {inr(l.refund_from_supplier)} = <b>{inr(b.charge)}</b></>}
                    {me.can_see_profit && <> · Profit {inr(b.kept)} − {inr(b.charge)} = <b>{inr(b.profit)}</b> (commission doesn&apos;t count after cancelling)</>}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
        <div className="space-y-1 rounded-lg bg-gray-50 p-3 text-[13px]">
          <Row k={l.service === "visa" ? "Charged to client" : "Selling price"} v={<Money value={l.selling_price} />} />
          {Number(l.gst) > 0 && <Row k="GST (not profit)" v={<Money value={l.gst} />} />}
          {me.can_see_profit && <Row k={l.service === "visa" ? "Our cost (embassy + VFS)" : "Supplier cost"} v={<Money value={l.supplier_cost} />} />}
          {me.can_see_profit && (l.service !== "visa" || Number(l.commission_amount) > 0) && <Row k={`Commission${l.commission_type === "percent" ? ` (${l.commission_value}% of ${l.service === "flight" && Number(l.details?.base_fare) > 0 ? "base fare" : "cost"})` : ""}`} v={<Money value={l.commission_amount} />} />}
          {cancelled && <Row k="Refunds (client / supplier)" v={<>{inr(l.refund_to_client)} / {inr(l.refund_from_supplier)}</>} />}
          {me.can_see_profit && profit !== null && profit !== undefined && (
            <div className="mt-1 flex items-center justify-between border-t border-line pt-1.5 font-medium">
              <span>Profit {l.money?.margin != null && <span className="font-normal text-muted">({l.money.margin}%)</span>}</span>
              <span className="flex items-center gap-1.5">{Number(profit) < 0 && <Badge tone="red">Loss</Badge>}<Money value={profit} profit /></span>
            </div>
          )}
          {l.payment_due_date && <Row k="Client payment due" v={fdate(l.payment_due_date)} />}
          {l.supplier_due_date && <Row k="Supplier payment due" v={fdate(l.supplier_due_date)} />}
        </div>
      </div>
      <div className="space-y-2 border-t border-line px-4 py-3">
        {grouped.map(({ file, history }) => <FileItem key={file.id} f={file} history={history} maxId={maxId} customer={customer} />)}
        <DropZone compact fields={{ target: "line", case_id: l.case_id, line_id: l.id, kind: DEFAULT_KIND[l.service] }} label={grouped.length ? "Add another file" : `Drop the ${l.service === "visa" ? "visa copy or application form" : "ticket, voucher or policy"} here (PDF, JPG, PNG up to 10 MB)`} />
      </div>
      <Confirm open={del} onClose={() => setDel(false)} title="Delete this booking?" text="This removes the line and its numbers from the P&L. To keep history, cancel it instead." confirmLabel="Delete" pending={pending}
        onConfirm={() => run(() => deleteLine(l.id), { then: () => setDel(false) })} />
    </Card>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-3"><span className="text-muted">{k}</span><span className="tabular">{v}</span></div>;
}
