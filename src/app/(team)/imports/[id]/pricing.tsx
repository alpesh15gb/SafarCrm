"use client";
import { useState } from "react";
import { Field, cx } from "@/components/ui";
import { SupplierPicker } from "@/components/pickers";
import { SupplierQuickForm } from "@/components/forms/supplier-quick";
import { inr } from "@/lib/format";
import { amount, parseMoney } from "@/lib/money";
import type { Picked } from "./review-types";

/** Supplier, incoming price and client price for our own booking, with the profit or loss as you type.
 *  Staff who may not see profit enter only the supplier and the client price; the boss adds the cost later. */
export function Pricing({ canSeeProfit, supplier, setSupplier, sugs, price, setPrice }: {
  canSeeProfit: boolean; supplier: Picked | null; setSupplier: (s: Picked | null) => void;
  sugs: { id: string; name: string }[]; price: { cost: string; sale: string }; setPrice: (p: { cost: string; sale: string }) => void;
}) {
  const [addSup, setAddSup] = useState<string | null>(null);
  const both = parseMoney(price.cost).kind === "value" && parseMoney(price.sale).kind === "value";
  const profit = amount(price.sale) - amount(price.cost);
  const bad = (v: string) => v.trim() !== "" && parseMoney(v).kind === "invalid";
  return (
    <div className="space-y-3 rounded-lg border border-line p-3">
      <div className="text-[13px] font-medium">Supplier and price</div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Supplier" hint="Where you booked it. The ticket carries our name, so choose it yourself.">
          {addSup !== null ? (
            <div className="rounded-lg border border-dashed border-line p-3">
              <SupplierQuickForm initialName={addSup} onCreated={(s) => { setSupplier({ id: s.id, label: s.name }); setAddSup(null); }} />
              <button type="button" className="mt-2 text-xs link" onClick={() => setAddSup(null)}>Pick an existing supplier</button>
            </div>
          ) : (
            <SupplierPicker value={supplier} service="flight" onChange={(o) => setSupplier(o ? { id: o.id, label: o.label } : null)}
              footer={(q, close) => <button type="button" className="w-full rounded px-2 py-1.5 text-left text-sm link" onClick={() => { setAddSup(q); close(); }}>+ Quick add supplier{q ? ` “${q}”` : ""}</button>} />
          )}
          {!supplier && addSup === null && sugs.length > 0 && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted">Recent:</span>
              {sugs.map((s) => (
                <button key={s.id} type="button" className="rounded-full border border-line px-2 py-0.5 hover:bg-gray-50" onClick={() => setSupplier({ id: s.id, label: s.name })}>{s.name}</button>
              ))}
            </div>
          )}
        </Field>
        <div className={cx("grid gap-3", canSeeProfit ? "grid-cols-2" : "grid-cols-1")}>
          {canSeeProfit && (
            <Field label="Incoming (₹)" hint="What the supplier charges us">
              <input className={cx("field tabular", bad(price.cost) && "!border-red-400 !bg-red-50")} inputMode="decimal" value={price.cost} placeholder="0" onChange={(e) => setPrice({ ...price, cost: e.target.value })} />
            </Field>
          )}
          <Field label="Client price (₹)" hint="What the client pays">
            <input className={cx("field tabular", bad(price.sale) && "!border-red-400 !bg-red-50")} inputMode="decimal" value={price.sale} placeholder="0" onChange={(e) => setPrice({ ...price, sale: e.target.value })} />
          </Field>
        </div>
      </div>
      {canSeeProfit && both && (
        <p role="status" className={cx("rounded-lg px-3 py-2 text-sm font-medium tabular",
          profit > 0 ? "bg-emerald-50 text-emerald-900" : profit < 0 ? "bg-red-50 text-red-800" : "bg-gray-50 text-muted")}>
          {profit > 0 ? `Profit ${inr(profit)}` : profit < 0 ? `Loss ${inr(-profit)}` : "No profit, no loss"}
          {amount(price.sale) > 0 && profit !== 0 && Math.abs(profit) < amount(price.sale) * 10 ? <span className="ml-1 font-normal">({Math.round((profit / amount(price.sale)) * 1000) / 10}% of the client price)</span> : null}
        </p>
      )}
      {/* "48,50048,500" typed twice is still a number: say so when the two prices are far apart */}
      {both && amount(price.cost) > 0 && amount(price.sale) > 0 && Math.max(amount(price.cost), amount(price.sale)) > 3 * Math.min(amount(price.cost), amount(price.sale)) && (
        <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
          The two prices are very far apart ({inr(amount(price.cost))} and {inr(amount(price.sale))}). Check for a typo before confirming.
        </p>
      )}
      <p className="text-xs text-muted">
        {canSeeProfit ? "Typed by you, never read from the ticket. Leave both empty to price it later on the Bookings tab." : "The incoming price is added by the boss. Until then the booking shows as not fully priced."}
      </p>
    </div>
  );
}
