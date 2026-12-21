"use client";
import { useEffect, useState } from "react";
import { Button, Field } from "@/components/ui";
import { Dialog, useAction } from "@/components/client";
import { useApp } from "@/components/shell/shell";
import { cancelLine } from "@/actions/bookings";
import { SERVICE_LABEL } from "@/lib/constants";
import { amount, lineProfit } from "@/lib/money";
import { inr } from "@/lib/format";
import type { Line } from "./booking-types";

export function CancelDialog({ line, onClose }: { line: Line | null; onClose: () => void }) {
  const { me } = useApp();
  const { run, pending } = useAction();
  const [v, setV] = useState({ reason: "", cancellation_charge: "", refund_to_client: "", refund_from_supplier: "" });
  useEffect(() => { if (line) setV({ reason: "", cancellation_charge: "", refund_to_client: "", refund_from_supplier: "" }); }, [line]);
  if (!line) return null;
  const n = amount;
  const after = lineProfit({ ...line, status: "cancelled", refund_to_client: n(v.refund_to_client), refund_from_supplier: n(v.refund_from_supplier) });
  return (
    <Dialog open={!!line} onClose={onClose} title="Cancel booking"
      footer={<><Button onClick={onClose}>Keep booking</Button><Button variant="primary" className="!border-red-600 !bg-red-600" disabled={pending || !v.reason.trim()}
        onClick={() => run(() => cancelLine(line.id, { reason: v.reason, cancellation_charge: v.cancellation_charge, refund_to_client: v.refund_to_client, refund_from_supplier: v.refund_from_supplier }), { then: onClose })}>Cancel booking</Button></>}>
      <div className="space-y-3">
        <p className="text-[13px] text-muted">{SERVICE_LABEL[line.service]} {line.summary} · sold for {inr(line.selling_price)}{me.can_see_profit && <>, cost {inr(line.supplier_cost)}</>}</p>
        <Field label="Reason" required><input className="field" autoFocus value={v.reason} onChange={(e) => setV({ ...v, reason: e.target.value })} /></Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Supplier cancellation charge (₹)">
            <input className="field tabular" inputMode="decimal" value={v.cancellation_charge}
              onChange={(e) => setV({ ...v, cancellation_charge: e.target.value, refund_from_supplier: e.target.value === "" || !me.can_see_profit ? v.refund_from_supplier : String(Math.max(0, Math.round((Number(line.supplier_cost) - n(e.target.value)) * 100) / 100)) })} />
          </Field>
          <Field label="Refund from supplier (₹)" hint={me.can_see_profit ? `Charge + refund = supplier cost ${inr(line.supplier_cost)}` : undefined}><input className="field tabular" inputMode="decimal" value={v.refund_from_supplier}
            onChange={(e) => setV({ ...v, refund_from_supplier: e.target.value, cancellation_charge: e.target.value === "" || !me.can_see_profit ? v.cancellation_charge : String(Math.max(0, Math.round((Number(line.supplier_cost) - n(e.target.value)) * 100) / 100)) })} /></Field>
          <Field label="Refund to client (₹)"><input className="field tabular" inputMode="decimal" value={v.refund_to_client} onChange={(e) => setV({ ...v, refund_to_client: e.target.value })} /></Field>
        </div>
        {Number(line.gst) > 0 && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
            The client also paid {inr(line.gst)} GST on this booking. It goes back to them with the refund, so they are owed{" "}
            <b>{inr(n(v.refund_to_client) + Number(line.gst))}</b> in total ({inr(n(v.refund_to_client))} refund + {inr(line.gst)} GST).
          </p>
        )}
        {me.can_see_profit && (
          <p className="rounded-lg bg-gray-50 px-3 py-2 text-[13px]">Profit after cancellation: <b className={after < 0 ? "text-red-600" : "text-emerald-700"}>{inr(after)}</b></p>
        )}
      </div>
    </Dialog>
  );
}
