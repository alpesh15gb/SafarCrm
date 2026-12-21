"use client";
import { Card } from "@/components/ui";
import { Toggle, useAction } from "@/components/client";
import { saveSettings } from "@/actions/settings";
import type { S } from "./types";

const PORTAL: [string, string][] = [
  ["show_case", "Show new cases in the portal"], ["show_bookings", "Show booking details"], ["show_files", "Show tickets and files marked visible"],
  ["show_payments", "Show payment summary"], ["show_line_prices", "Show price per line (otherwise the total only)"],
];

export function PortalTab({ settings }: { settings: S }) {
  const { run, pending } = useAction();
  const d = settings.portal_defaults;
  return (
    <div className="grid max-w-4xl gap-4 lg:grid-cols-2">
      <Card title="Defaults for new cases">
        <div className="space-y-3">
          {PORTAL.map(([k, l]) => <Toggle key={k} label={l} checked={!!d[k]} disabled={pending} onChange={(x) => run(() => saveSettings({ portal_defaults: { ...d, [k]: x } }))} />)}
          <p className="text-xs text-muted">Each case can override these in its “Client view” panel; each booking and file has its own “Visible to client” switch.</p>
        </div>
      </Card>
      <Card title="Portal rules">
        <div className="space-y-3">
          <Toggle label="Hide cases until they are Confirmed" checked={!!settings.portal_hide_until_confirmed} disabled={pending} onChange={(x) => run(() => saveSettings({ portal_hide_until_confirmed: x }))} />
          <Toggle label="Let clients upload documents (they arrive as “Pending review”)" checked={!!settings.portal_allow_uploads} disabled={pending} onChange={(x) => run(() => saveSettings({ portal_allow_uploads: x }))} />
          <p className="text-xs text-muted">Clients never see supplier names, costs, commission, profit, internal notes, tasks or the activity log. Invite a client from their customer page.</p>
        </div>
      </Card>
    </div>
  );
}
