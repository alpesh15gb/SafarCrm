"use client";
import { Button, Card } from "@/components/ui";
import { Toggle, useAction } from "@/components/client";
import { runRemindersNow, saveSettings } from "@/actions/settings";
import type { S } from "./types";

const REMINDERS: [string, string, string][] = [
  ["passport_visa", "Passport or visa expiring", "6 months before expiry"],
  ["trip_upcoming", "Trip coming up (web check-in, final documents)", "2 days before travel"],
  ["web_checkin", "Web check-in opens", "An alert for each ticketed flight, 48 hours before departure; with no flight legs typed, two days before the case's From and To dates"],
  ["client_due", "Client payment due", "On the due date, if a balance is left"],
  ["supplier_due", "Supplier payment due", "On the due date, from the supplier's credit days"],
  ["hotel_cancel", "Hotel free cancellation ending", "1 day before the deadline"],
  ["no_insurance", "International trip without insurance", "When the flight is saved"],
  ["birthday", "Customer birthday or anniversary", "On the day"],
  ["auto_stage", "Move the stage forward automatically", "Confirmed on the first client payment; Booked when every booking is confirmed"],
  ["auto_complete", "Complete a case automatically", "When every booking is confirmed and priced, the client and suppliers are paid, and no alert is left"],
  ["ticket_name", "Ticket name differs from the passport", "Flights in the next 21 days, checked every 15 minutes"],
  ["missing_docs", "Passport details missing for an international trip", "Trips in the next 30 days, checked every 15 minutes"],
];

export function RemindersTab({ settings }: { settings: S }) {
  const { run, pending } = useAction();
  const a = settings.auto_reminders;
  return (
    <Card title="Automatic reminders" className="max-w-3xl" action={<Button size="sm" disabled={pending} onClick={() => run(() => runRemindersNow())}>Check now</Button>}>
      <p className="mb-3 text-[13px] text-muted">These show as alerts on the case (and in Needs attention on the dashboard), most of them made every morning at 6:00 IST. Each reminder is created once, and closes by itself when its reason is gone (for example, the payment arrives).</p>
      <ul className="divide-y divide-line">
        {REMINDERS.map(([k, l, w]) => (
          <li key={k} className="flex items-center justify-between gap-3 py-2.5">
            <div><div className="text-sm">{l}</div><div className="text-xs text-muted">{w}</div></div>
            <Toggle checked={a[k] !== false} disabled={pending} onChange={(x) => run(() => saveSettings({ auto_reminders: { ...a, [k]: x } }))} />
          </li>
        ))}
      </ul>
    </Card>
  );
}
