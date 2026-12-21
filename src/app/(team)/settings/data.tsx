"use client";
import { Download } from "lucide-react";
import { Card, btnClass } from "@/components/ui";
import { fdatetime } from "@/lib/format";

export function DataTab({ backups, stale }: { backups: { at: string; db_size: string | null; files_size: string | null }[]; stale: boolean }) {
  const last = backups[0];
  return (
    <div className="grid max-w-4xl gap-4 lg:grid-cols-2">
      <Card title="Export all data">
        <p className="mb-3 text-[13px] text-muted">Download every customer, case, booking, payment, task and the activity log as one Excel workbook. ID numbers stay encrypted and are not included.</p>
        <a className={btnClass("primary")} href="/api/export?export=all"><Download className="h-4 w-4" />Export all data to Excel</a>
      </Card>
      <Card title="Backups">
        {last ? (
          <div className="space-y-2 text-[13px]">
            <p className={stale ? "rounded-lg bg-red-50 px-3 py-2 font-medium text-red-700" : "rounded-lg bg-emerald-50 px-3 py-2 text-emerald-900"}>
              Last backup on the server: <b>{fdatetime(last.at)}</b>{last.db_size && ` (database ${last.db_size}, files ${last.files_size ?? "?"})`}.
              {stale && " That is more than a day ago: the nightly backup may have stopped. Ask whoever manages the server to check it."}
            </p>
            <ul className="text-xs text-muted">{backups.slice(1).map((b) => <li key={b.at}>{fdatetime(b.at)} · {b.db_size}</li>)}</ul>
          </div>
        ) : (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-[13px] font-medium text-red-700">No backup has been recorded on this server yet. Ask whoever manages the server to set up the nightly backup (DEPLOY.md, step 7).</p>
        )}
        <p className="mt-3 text-xs text-muted">Backups stay on the server for 30 days. Copy them to another place every week, so a server failure can&apos;t take them too.</p>
      </Card>
    </div>
  );
}
