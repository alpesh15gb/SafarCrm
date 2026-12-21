"use client";
import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { cx } from "@/components/ui";
import { bookingForCompare } from "@/actions/imports";
import type { Draft, DraftSegment } from "@/lib/imports/schema";

/** Field-by-field: what the booking has now vs what the reviewed ticket says. Required before changing a booking that has data. */
const ticketKey = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

export function Comparison({ lineId, draft, compared, setCompared, reissue, onReissueCheck }: { lineId: string; draft: Draft; compared: boolean; setCompared: (v: boolean) => void; reissue: boolean; onReissueCheck: (hasNew: boolean | null) => void }) {
  const [line, setLine] = useState<Awaited<ReturnType<typeof bookingForCompare>> | undefined>(undefined);
  useEffect(() => { setLine(undefined); bookingForCompare(lineId).then(setLine).catch(() => setLine(null)); }, [lineId]);
  const oldKeys = new Set((((line?.details.tickets as Record<string, string>[] | undefined) ?? [])).map((t) => ticketKey(t.number ?? "")));
  const freshTickets = draft.passengers.flatMap((p) => p.tickets.map((t) => t.number.value)).filter((n) => n.trim() && !oldKeys.has(ticketKey(n)));
  const hasNew = line ? freshTickets.length > 0 : null;
  useEffect(() => { onReissueCheck(hasNew); }, [hasNew, onReissueCheck]);
  useEffect(() => () => onReissueCheck(null), [onReissueCheck]);
  const old = (line?.details.sectors as Record<string, string>[] | undefined) ?? [];
  const oldT = (line?.details.tickets as Record<string, string>[] | undefined) ?? [];
  const n = Math.max(old.length, draft.segments.length);
  const KEYS: [string, (s: DraftSegment) => string, string][] = [
    ["Route", (s) => `${s.from.value}→${s.to.value}`, "route"], ["Departs", (s) => `${s.dep_date.value} ${s.dep_time.value}`.trim(), "dep"],
    ["Arrives", (s) => `${s.arr_date.value} ${s.arr_time.value}`.trim(), "arr"], ["Flight", (s) => s.flight_no.value, "flight_no"],
  ];
  const oldVal = (s: Record<string, string> | undefined, k: string) => !s ? "" : k === "route" ? `${s.from}→${s.to}` : k === "dep" ? `${s.date ?? ""} ${s.dep ?? ""}`.trim() : k === "arr" ? `${s.arr_date ?? ""} ${s.arr ?? ""}`.trim() : s[k] ?? "";
  // an update that changes nothing (same flights, no new ticket number) needs no comparison tick
  const nothingDiffers = !!line && !reissue && freshTickets.length === 0
    && Array.from({ length: n }).every((_, i) => KEYS.every(([, get, k]) => oldVal(old[i], k) === (draft.segments[i] ? get(draft.segments[i]) : "")));
  // `compared` too: switching from Reissue to Update clears the tick, and there is no box to tick when nothing differs
  useEffect(() => { if (nothingDiffers && !compared) setCompared(true); }, [nothingDiffers, compared, setCompared]);
  if (line === undefined) return <p className="text-xs text-muted">Loading the booking…</p>;
  if (line === null) return <p role="alert" className="text-xs text-red-700">That booking could not be loaded.</p>;
  const newTickets = draft.passengers.flatMap((p) => p.tickets.map((t) => `${p.name_as_issued.value}: ${t.number.value}`));
  return (
    <div className="space-y-2 rounded-lg border border-line p-3 text-[13px]">
      <div className="font-medium">Compare before {reissue ? "reissuing" : "updating"} ({line.summary})</div>
      <table className="w-full">
        <thead><tr className="text-left text-xs text-muted"><th className="py-1">Flight</th><th>Field</th><th>Now</th><th>From the ticket</th></tr></thead>
        <tbody>
          {Array.from({ length: n }).flatMap((_, i) => KEYS.map(([label, get, k]) => {
            const a = oldVal(old[i], k), b = draft.segments[i] ? get(draft.segments[i]) : "";
            return <tr key={`${i}-${k}`} className={cx("border-t border-line", a !== b && "bg-amber-50")}><td className="py-1">{i + 1}</td><td>{label}</td><td className="font-mono">{a || "—"}</td><td className="font-mono">{b || "—"}</td></tr>;
          }))}
          <tr className={cx("border-t border-line align-top", freshTickets.length > 0 && "bg-amber-50")}><td className="py-1" colSpan={2}>Tickets</td>
            <td className="font-mono text-xs">{oldT.map((t) => <div key={t.number}>{t.name_as_issued || t.passenger}: {t.number}</div>)}{oldT.length === 0 && "—"}</td>
            <td className="font-mono text-xs">{newTickets.map((t) => <div key={t}>{t}</div>)}</td></tr>
        </tbody>
      </table>
      {reissue && !hasNew && (
        <p role="alert" className="rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-800">No new ticket number on this document, so it isn&apos;t evidence of a reissue. Choose Update if the tickets are unchanged.</p>
      )}
      <p className="text-xs text-muted">{reissue ? "The reissued travellers' old tickets go to the booking's history; other travellers keep theirs. No new sale is created; prices stay as they are." : "Changed flights are kept in history. Prices stay as they are."}</p>
      {nothingDiffers
        ? <p className="flex items-center gap-1.5 text-xs text-emerald-800"><Check className="h-3.5 w-3.5" />The ticket matches this booking: nothing to compare.</p>
        : <label className="flex items-center gap-2"><input type="checkbox" checked={compared} onChange={(e) => setCompared(e.target.checked)} />I compared every highlighted difference with the original</label>}
    </div>
  );
}
