"use client";
import { useMemo, useState } from "react";
import { Button, Card, Empty, ServiceIcon } from "@/components/ui";
import { SERVICES, SERVICE_LABEL, type Service } from "@/lib/constants";
import type { Pax } from "@/components/flight-pax";
import type { FileRow } from "./files";
import { type Line, type Lookups, type Cust, type Trip, iataFrom } from "./booking-types";
import { LineCard } from "./line-card";
import { LineDialog } from "./line-dialog";
import { CancelDialog } from "./cancel-dialog";

export function BookingsTab({ caseId, lines, travellers, maxId, customer, lookups, files, trip }: {
  caseId: string; lines: Line[]; travellers: Pax[]; maxId: string; customer: Cust; lookups: Lookups; files: FileRow[]; trip: Trip;
}) {
  const [dlg, setDlg] = useState<{ line?: Line; service?: Service } | null>(null);
  const iata = useMemo(() => iataFrom(lookups), [lookups]);
  const [cancel, setCancel] = useState<Line | null>(null);

  return (
    <div className="space-y-3">
      <Datalists lookups={lookups} />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] text-muted">Add:</span>
        {SERVICES.map((s) => (
          <Button key={s} size="sm" onClick={() => setDlg({ service: s })}><ServiceIcon service={s} />{SERVICE_LABEL[s]}</Button>
        ))}
      </div>
      {/* each button opens the service it names: no "Add booking" that always opened a flight (QA, 2026-11-18) */}
      {lines.length === 0 && !dlg && <Card><Empty text="No bookings yet. What did the client book?" action={
        <span className="flex flex-wrap justify-center gap-2">
          {SERVICES.map((s) => <Button key={s} size="sm" variant={s === "flight" ? "primary" : "secondary"} onClick={() => setDlg({ service: s })}><ServiceIcon service={s} />{SERVICE_LABEL[s]}</Button>)}
        </span>} /></Card>}
      {lines.map((l) => (
        <LineCard
          key={l.id}
          line={l}
          travellers={travellers}
          maxId={maxId}
          customer={customer}
          files={files.filter((f) => f.booking_line_id === l.id)}
          onEdit={() => setDlg({ line: l })}
          onCancel={() => setCancel(l)}
          trip={trip}
          iata={iata}
        />
      ))}
      <LineDialog open={!!dlg} onClose={() => setDlg(null)} caseId={caseId} line={dlg?.line} service={dlg?.service} travellers={travellers} trip={trip} />
      <CancelDialog line={cancel} onClose={() => setCancel(null)} />
    </div>
  );
}

function Datalists({ lookups }: { lookups: Lookups }) {
  return (
    <>
      {["airline", "hotel_chain", "insurer", "city", "country"].map((k) => (
        <datalist key={k} id={`dl-${k}`}>{(lookups[k] ?? []).map((v) => <option key={v.value} value={v.value} />)}</datalist>
      ))}
      <datalist id="dl-airport">{(lookups.airport ?? []).map((v) => <option key={v.value} value={v.value}>{v.extra.city}</option>)}</datalist>
    </>
  );
}
