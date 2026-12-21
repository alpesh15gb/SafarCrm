"use client";
import { AlertTriangle, Check, Info, Plus, X } from "lucide-react";
import { Badge, Button, Card, cx } from "@/components/ui";
import { reviewIssues, tripType, type Draft, type DraftSegment, type Field as F } from "@/lib/imports/schema";
import { offsetLabel } from "@/lib/flight-time";
import type { ImportRow } from "./review-types";

const SEG_FIELDS: [keyof DraftSegment, string, string][] = [
  ["from", "From", "w-16 uppercase"], ["to", "To", "w-16 uppercase"], ["dep_date", "Departs", "w-36"], ["dep_time", "Time", "w-20"],
  ["arr_date", "Arrives", "w-36"], ["arr_time", "Time", "w-20"], ["airline", "Airline", "w-32"], ["flight_no", "Flight", "w-24 uppercase"],
  ["cabin", "Cabin", "w-24"], ["baggage", "Baggage", "w-24"],
];

export function StatusBar({ row, providerHint, reading }: { row: ImportRow; providerHint: string | null; reading: boolean }) {
  if (reading) return <p role="status" className="rounded-lg bg-sky-50 px-3 py-2 text-[13px] text-sky-900">Reading the ticket… this page updates by itself. You can start typing below at any time.</p>;
  if (row.status === "failed") {
    return (
      <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">
        <b>Not read automatically.</b> {row.error_summary ?? "Something went wrong."} Enter the details below from the original on the left; nothing is lost.
      </p>
    );
  }
  if (row.status === "received" && providerHint) return <p className="rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-900">{providerHint}</p>;
  if (row.status === "rejected" || row.status === "duplicate") return <p className="rounded-lg bg-gray-100 px-3 py-2 text-[13px]">Closed: {row.reject_reason}</p>;
  if (row.status === "needs_review") {
    return <p className="rounded-lg bg-gray-50 px-3 py-2 text-[13px] text-muted">
      {row.provider && row.provider !== "none" ? "Read automatically. Check every value against the original; highlighted fields need attention." : "Manual entry."} Nothing is saved to a case until you confirm.
    </p>;
  }
  return null;
}

export function Issues({ issues }: { issues: ReturnType<typeof reviewIssues> }) {
  if (!issues.length) return <p className="flex items-center gap-1.5 rounded-lg bg-emerald-50 px-3 py-2 text-[13px] text-emerald-900"><Check className="h-4 w-4" />No problems found. Still compare against the original.</p>;
  return (
    <ul className="space-y-1" aria-label="Things to check">
      {issues.map((i, k) => (
        <li key={k} className={cx("flex items-start gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px]", i.tone === "red" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900")}>
          {i.tone === "red" ? <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />}{i.text}
        </li>
      ))}
    </ul>
  );
}

/** One editable value: highlighted when missing, uncertain or contradicted; shows where it came from and the original reading. */
function FieldInput({ f, onChange, label, className, readOnly, problem }: { f: F; onChange: (v: string) => void; label: string; className?: string; readOnly?: boolean; problem?: "red" | "amber" }) {
  const tone = problem ?? (f.flag === "uncertain" ? "amber" : undefined);
  const hint = [f.page ? `page ${f.page}` : "", f.evidence ? `“${f.evidence}”` : "", f.original !== undefined && f.original !== f.value ? `read as “${f.original}”` : "", f.note ?? ""].filter(Boolean).join(" · ");
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <input aria-label={label} title={hint || label} readOnly={readOnly} value={f.value} onChange={(e) => onChange(e.target.value)} aria-invalid={tone === "red"}
        className={cx("field !h-8 !px-2 text-[13px]", className, tone === "red" && "!border-red-400 !bg-red-50", tone === "amber" && "!border-amber-400 !bg-amber-50")} />
    </label>
  );
}

const setF = (fld: F, v: string) => {
  if (fld.original === undefined && fld.value !== v) fld.original = fld.value;   // keep what was read before the first correction
  fld.value = v;
  delete fld.flag;
};

export function DraftEditor({ draft: d, upd, readOnly, issueAt }: { draft: Draft; upd: (fn: (d: Draft) => void) => void; readOnly: boolean; issueAt: (p: string) => { tone: "red" | "amber" }[] }) {
  const tone = (p: string) => { const l = issueAt(p); return l.some((x) => x.tone === "red") ? "red" as const : l.length ? "amber" as const : undefined; };
  const blankSeg = (key: string): DraftSegment => ({ key, from: { value: "" }, to: { value: "" }, dep_date: { value: "" }, dep_time: { value: "" }, arr_date: { value: "" }, arr_time: { value: "" }, airline: { value: "" }, flight_no: { value: "" }, cabin: { value: "" }, baggage: { value: "" }, fare_basis: { value: "" } });
  return (
    <div className="space-y-4">
      <Card title={`Flights (${d.segments.length}) · ${tripType(d)}`} pad={false}>
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead><tr className="text-left text-xs text-muted">{["#", ...SEG_FIELDS.map((x) => x[1]), ""].map((h, i) => <th key={i} className="px-1.5 py-1.5 font-medium">{h}</th>)}</tr></thead>
            <tbody>
              {d.segments.map((s, i) => (
                <tr key={s.key} className="border-t border-line align-top">
                  <td className="px-1.5 py-1.5 text-muted">{i + 1}{offsetLabel({ date: s.dep_date.value, arr_date: s.arr_date.value }) ? <sup className="ml-0.5 text-coral-dark">{offsetLabel({ date: s.dep_date.value, arr_date: s.arr_date.value })}</sup> : null}</td>
                  {SEG_FIELDS.map(([k, label, cls]) => (
                    <td key={k} className="px-1 py-1">
                      <FieldInput f={s[k] as F} label={`Flight ${i + 1} ${label}`} className={cls} readOnly={readOnly}
                        problem={tone(`segments.${i}.${k}`)}
                        onChange={(v) => upd((n) => setF(n.segments[i][k] as F, ["from", "to", "flight_no"].includes(k) ? v.toUpperCase() : v))} />
                    </td>
                  ))}
                  <td className="px-1 py-1">{!readOnly && <button type="button" aria-label={`Remove flight ${i + 1}`} className="p-1 text-muted hover:text-red-600" onClick={() => upd((n) => {
                    const key = n.segments[i].key;
                    n.segments.splice(i, 1);
                    n.passengers.forEach((p) => p.tickets.forEach((t) => { t.segments = t.segments.filter((x) => x !== key); }));
                  })}><X className="h-4 w-4" /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!readOnly && <div className="border-t border-line px-3 py-2"><Button size="sm" onClick={() => upd((n) => {
          const key = `s${Math.max(0, ...n.segments.map((x) => Number(x.key.slice(1)) || 0)) + 1}`;
          n.segments.push({ ...blankSeg(key), from: { value: n.segments.at(-1)?.to.value ?? "" } });
        })}><Plus className="h-3.5 w-3.5" />Add flight</Button>
          <span className="ml-2 text-xs text-muted">Dates as printed (YYYY-MM-DD). Leave the arrival date empty if the ticket doesn&apos;t show it.</span></div>}
      </Card>

      <Card title={`Passengers (${d.passengers.length})`} pad={false}>
        <ul className="divide-y divide-line">
          {d.passengers.map((p, i) => (
            <li key={p.key} className="space-y-2 px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-56 flex-1"><FieldInput f={p.name_as_issued} label={`Passenger ${i + 1} name as issued`} readOnly={readOnly} className="font-mono" problem={tone(`passengers.${i}.name_as_issued`)}
                  onChange={(v) => upd((n) => setF(n.passengers[i].name_as_issued, v))} /></div>
                <div className="w-20"><FieldInput f={p.pax_type} label={`Passenger ${i + 1} type`} readOnly={readOnly} onChange={(v) => upd((n) => setF(n.passengers[i].pax_type, v.toUpperCase()))} /></div>
                {!readOnly && d.passengers.length > 1 && <button type="button" aria-label={`Remove passenger ${i + 1}`} className="p-1 text-muted hover:text-red-600" onClick={() => upd((n) => { n.passengers.splice(i, 1); })}><X className="h-4 w-4" /></button>}
              </div>
              {p.tickets.map((t, j) => (
                <div key={j} className="flex flex-wrap items-center gap-2 pl-3 text-[13px]">
                  <span className="text-xs text-muted">Ticket</span>
                  <div className="w-44"><FieldInput f={t.number} label={`Passenger ${i + 1} ticket ${j + 1}`} readOnly={readOnly} className="font-mono" problem={tone(`passengers.${i}.tickets.${j}`)}
                    onChange={(v) => upd((n) => setF(n.passengers[i].tickets[j].number, v))} /></div>
                  <span className="text-xs text-muted">covers</span>
                  {d.segments.map((s, k) => (
                    <label key={s.key} className="flex items-center gap-1 text-xs">
                      <input type="checkbox" disabled={readOnly} checked={t.segments.includes(s.key)} onChange={(e) => upd((n) => {
                        const tt = n.passengers[i].tickets[j];
                        tt.segments = e.target.checked ? [...tt.segments, s.key] : tt.segments.filter((x) => x !== s.key);
                      })} />{k + 1}
                    </label>
                  ))}
                  {!readOnly && <button type="button" aria-label="Remove ticket" className="p-1 text-muted hover:text-red-600" onClick={() => upd((n) => { n.passengers[i].tickets.splice(j, 1); })}><X className="h-3.5 w-3.5" /></button>}
                </div>
              ))}
              {(p.ff ?? []).map((ff, j) => (
                <div key={`ff${j}`} className="flex flex-wrap items-center gap-2 pl-3 text-[13px]">
                  <span className="text-xs text-muted">Frequent flyer</span>
                  <input className="field !h-8 w-24 !px-2 text-[13px] uppercase" aria-label={`Passenger ${i + 1} frequent flyer ${j + 1} airline`} placeholder="Airline" readOnly={readOnly} value={ff.airline}
                    onChange={(e) => upd((n) => { n.passengers[i].ff![j].airline = e.target.value.toUpperCase(); })} />
                  <input className="field !h-8 w-40 !px-2 font-mono text-[13px] uppercase" aria-label={`Passenger ${i + 1} frequent flyer ${j + 1} number`} placeholder="Number" readOnly={readOnly} value={ff.number}
                    onChange={(e) => upd((n) => {
                      const x = n.passengers[i].ff![j], al = x.airline.trim().toUpperCase();
                      let v = e.target.value.toUpperCase().replace(/\s+/g, "");
                      // "6E12345678" typed with airline 6E: the code belongs in the airline box, not twice
                      if (al && /^([A-Z][A-Z0-9]|\d[A-Z])$/.test(al) && v.startsWith(al) && v.length > al.length + 3) v = v.slice(al.length);
                      x.number = v;
                    })} />
                  {!readOnly && <button type="button" aria-label="Remove frequent flyer number" className="p-1 text-muted hover:text-red-600" onClick={() => upd((n) => { n.passengers[i].ff!.splice(j, 1); })}><X className="h-3.5 w-3.5" /></button>}
                </div>
              ))}
              {!readOnly && <div className="flex gap-3 pl-3">
                <button type="button" className="text-xs link" onClick={() => upd((n) => { n.passengers[i].tickets.push({ number: { value: "" }, segments: n.segments.map((s) => s.key) }); })}>+ ticket number</button>
                <button type="button" className="text-xs link" onClick={() => upd((n) => { n.passengers[i].ff = [...(n.passengers[i].ff ?? []), { airline: "", number: "" }]; })}>+ frequent flyer</button>
              </div>}
            </li>
          ))}
        </ul>
        {!readOnly && <div className="border-t border-line px-3 py-2"><Button size="sm" onClick={() => upd((n) => {
          n.passengers.push({ key: `p${Math.max(0, ...n.passengers.map((x) => Number(x.key.slice(1)) || 0)) + 1}`, name_as_issued: { value: "" }, pax_type: { value: "ADT" }, tickets: [{ number: { value: "" }, segments: n.segments.map((s) => s.key) }] });
        })}><Plus className="h-3.5 w-3.5" />Add passenger</Button></div>}
      </Card>

      <Card title="References">
        <div className="grid gap-3 sm:grid-cols-2">
          <RefList title="Airline PNR" hint="The airline's booking reference" items={d.airline_pnrs} readOnly={readOnly}
            onChange={(list) => upd((n) => { n.airline_pnrs = list; })} upper />
          <RefList title="Supplier / GDS references" hint="Agency, consolidator or GDS references (kept separate from the airline PNR)" items={d.supplier_refs} readOnly={readOnly}
            onChange={(list) => upd((n) => { n.supplier_refs = list; })} />
        </div>      </Card>

      <Card title="Amounts on the document" sub="Evidence only. These never become a selling price, cost, GST, commission, receipt or refund.">
        {d.amounts.length === 0 ? <p className="text-sm text-muted">None read.</p> : (
          <ul className="space-y-1 text-[13px]">
            {d.amounts.map((a, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <span className="min-w-32 text-muted">{a.label || "Amount"}</span>
                <span className="font-mono">{a.currency.value} {a.amount.value}</span>
                <Badge tone="grey">{a.scope === "document" ? "whole document" : a.scope === "passenger" ? `passenger ${(d.passengers.findIndex((p) => p.key === a.passenger_key) + 1) || "?"}` : "scope not stated"}</Badge>
                {a.amount.page ? <span className="text-xs text-muted">page {a.amount.page}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function RefList({ title, hint, items, onChange, readOnly, upper }: { title: string; hint: string; items: Draft["airline_pnrs"]; onChange: (l: Draft["airline_pnrs"]) => void; readOnly: boolean; upper?: boolean }) {
  return (
    <div>
      <div className="text-[13px] font-medium">{title}</div>
      <div className="mb-1 text-xs text-muted">{hint}</div>
      <div className="space-y-1">
        {items.map((r, i) => (
          <div key={i} className="flex items-center gap-1">
            <input className="field !h-8 font-mono text-[13px]" aria-label={`${title} ${i + 1}`} readOnly={readOnly} value={r.value}
              onChange={(e) => onChange(items.map((x, j) => (j === i ? { ...x, value: upper ? e.target.value.toUpperCase() : e.target.value } : x)))} />
            {r.kind && <span className="whitespace-nowrap text-xs text-muted">{r.kind}</span>}
            {!readOnly && <button type="button" aria-label="Remove" className="p-1 text-muted hover:text-red-600" onClick={() => onChange(items.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></button>}
          </div>
        ))}
        {!readOnly && <button type="button" className="text-xs link" onClick={() => onChange([...items, { value: "" }])}>+ add</button>}
      </div>
    </div>
  );
}
