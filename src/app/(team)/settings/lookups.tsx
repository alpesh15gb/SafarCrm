"use client";
import { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { Button, Card, cx } from "@/components/ui";
import { Confirm, useAction } from "@/components/client";
import { addLookup, removeLookup } from "@/actions/settings";

const KINDS: [string, string][] = [["airline", "Airlines"], ["hotel_chain", "Hotel chains"], ["insurer", "Insurers"], ["city", "Cities"], ["airport", "Airports"], ["country", "Countries (visa)"], ["lead_source", "Lead sources"], ["document_type", "Document types"]];

export function LookupsTab({ kind, items }: { kind: string; items: { id: string; value: string; extra: Record<string, string> }[] }) {
  const { run, pending } = useAction();
  const [v, setV] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("IN");
  const [del, setDel] = useState<{ id: string; value: string } | null>(null);
  return (
    <div className="max-w-3xl space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {KINDS.map(([k, l]) => <Link key={k} href={`/settings?tab=lookups&kind=${k}`} className={cx("rounded-full border px-2.5 py-1 text-xs", k === kind ? "border-coral bg-coral-soft text-coral-dark" : "border-line bg-white text-muted")}>{l}</Link>)}
      </div>
      <Card>
        <div className="mb-3 flex flex-wrap gap-2">
          <input className="field !w-56" placeholder={kind === "airport" ? "IATA code, e.g. IXZ" : "Add a value"} value={v} onChange={(e) => setV(kind === "airport" ? e.target.value.toUpperCase().slice(0, 3) : e.target.value)} />
          {kind === "airport" && <><input className="field !w-40" placeholder="City" value={city} onChange={(e) => setCity(e.target.value)} /><input className="field !w-20" placeholder="Country" value={country} onChange={(e) => setCountry(e.target.value.toUpperCase().slice(0, 2))} /></>}
          <Button disabled={pending || !v.trim()} onClick={() => run(() => addLookup(kind, v, kind === "airport" ? { city, country } : {}), { then: () => { setV(""); setCity(""); } })}>Add</Button>
        </div>
        {kind === "airport" && <p className="mb-3 text-xs text-muted">Airports with country IN are treated as domestic; any other code makes a flight international (used for the insurance reminder).</p>}
        <div className="flex flex-wrap gap-1.5">
          {items.map((i) => (
            <span key={i.id} className="inline-flex items-center gap-1 rounded-full border border-line bg-white py-0.5 pl-2.5 pr-1 text-[13px]">
              {i.value}{i.extra?.city && <span className="text-muted">· {i.extra.city}{i.extra.country && i.extra.country !== "IN" ? `, ${i.extra.country}` : ""}</span>}
              <button type="button" aria-label={`Remove ${i.value}`} className="rounded-full p-0.5 text-muted hover:bg-gray-100 hover:text-red-600" onClick={() => setDel(i)}><X className="h-3 w-3" /></button>
            </span>
          ))}
        </div>
      </Card>
      <Confirm open={!!del} onClose={() => setDel(null)} title={`Remove “${del?.value}”?`} text="It disappears from the drop-down lists. Bookings that already use it keep it." confirmLabel="Remove" pending={pending}
        onConfirm={() => del && run(() => removeLookup(del.id), { then: () => setDel(null) })} />
    </div>
  );
}
