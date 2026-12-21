"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, RotateCw, Save, Trash2 } from "lucide-react";
import { Button, Card, Field, cx } from "@/components/ui";
import { Dialog, useAction } from "@/components/client";
import { TicketUploadDialog } from "@/components/ticket-upload";
import { rejectImport, retryImport, saveImportDraft } from "@/actions/imports";
import { reviewIssues, type Draft } from "@/lib/imports/schema";
import type { ImportRow } from "./review-types";
import { StatusBar, Issues, DraftEditor } from "./draft-editor";
import { MatchAndConfirm } from "./match-confirm";

export function ReviewScreen({ row, initialDraft, isBoss, canSeeProfit, providerHint }: { row: ImportRow; initialDraft: Draft; isBoss: boolean; canSeeProfit: boolean; providerHint: string | null }) {
  const router = useRouter();
  const { run, pending } = useAction();
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [version, setVersion] = useState(row.draft_version);
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<"source" | "review">("review");
  const [replace, setReplace] = useState(false);
  const [reject, setReject] = useState(false);
  const [why, setWhy] = useState("");
  const editable = ["needs_review", "failed", "received"].includes(row.status);
  const reading = row.status === "processing" || (row.status === "received" && !providerHint && row.draft === null);

  // refresh while the worker is reading, without touching anything typed
  useEffect(() => {
    if (!reading) return;
    const h = setInterval(() => router.refresh(), 5000);
    return () => clearInterval(h);
  }, [reading, router]);
  // a refreshed page with a newer saved draft (worker finished, or someone else saved) replaces ours only if we have no edits
  useEffect(() => {
    if (!dirty && row.draft_version !== version) { setDraft((row.draft as Draft | null) ?? initialDraft); setVersion(row.draft_version); }
  }, [row.draft_version]); // eslint-disable-line react-hooks/exhaustive-deps -- only when a newer draft arrives, not when our own edits or save change the rest
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const upd = (fn: (d: Draft) => void) => { setDraft((d) => { const n = structuredClone(d); fn(n); return n; }); setDirty(true); };
  // nothing is flagged while the ticket is still being read: empty fields then are not mistakes
  const issues = useMemo(() => (reading ? [] : reviewIssues(draft)), [draft, reading]);
  const issueAt = (path: string) => issues.filter((i) => i.path === path || i.path.startsWith(path + "."));

  const save = () => run(() => saveImportDraft(row.id, version, draft), { refresh: false, then: (r) => { if (r.data) setVersion(r.data.version); setDirty(false); } });

  const source = (
    <div className="h-[75vh] overflow-hidden rounded-xl border border-line bg-gray-50">
      {row.mime === "application/pdf"
        ? <iframe title="Original ticket" src={`/api/imports/${row.id}/source`} className="h-full w-full" />
        // eslint-disable-next-line @next/next/no-img-element
        : <img src={`/api/imports/${row.id}/source`} alt="Original ticket" className="h-full w-full object-contain" />}
    </div>
  );

  return (
    <div className="space-y-4">
      <StatusBar row={row} providerHint={providerHint} reading={reading} />
      {row.status === "confirmed" && row.result && (
        <Card>
          <p className="flex flex-wrap items-center gap-2 text-sm"><Check className="h-4 w-4 text-emerald-600" />Confirmed on <b className="font-mono">{row.result.max_id}</b>.
            <Link className="inline-flex items-center gap-1 link" href={`/cases/${row.result.case_id}?tab=bookings`}>Open the booking <ArrowRight className="h-3.5 w-3.5" /></Link></p>
        </Card>
      )}

      {/* mobile: Source and Review tabs; desktop: side by side */}
      <div role="tablist" aria-label="Ticket import" className="flex gap-1 rounded-[10px] bg-gray-200/60 p-0.5 lg:hidden">
        {(["source", "review"] as const).map((t) => (
          <button key={t} role="tab" id={`tab-${t}`} aria-selected={tab === t} aria-controls={`panel-${t}`} type="button" onClick={() => setTab(t)}
            className={cx("flex-1 rounded-lg px-3 py-1.5 text-[13px] font-medium", tab === t ? "bg-white shadow" : "text-muted")}>
            {t === "source" ? "Source" : `Review${issues.some((i) => i.blocking) ? " (needs fixes)" : ""}`}
          </button>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section id="panel-source" role="tabpanel" aria-labelledby="tab-source" className={cx("min-w-0 lg:sticky lg:top-4 lg:block lg:self-start", tab === "source" ? "block" : "hidden")}>
          {source}
          <p className="mt-1 text-xs text-muted">{row.pages ? `${row.pages} page${row.pages === 1 ? "" : "s"} · ` : ""}Private file. <a className="link" href={`/api/imports/${row.id}/source?download=1`}>Download</a></p>
        </section>
        <section id="panel-review" role="tabpanel" aria-labelledby="tab-review" className={cx("min-w-0 space-y-4 lg:block", tab === "review" ? "block" : "hidden")}>
          {editable && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" disabled={pending || !dirty} onClick={save}><Save className="h-4 w-4" />{dirty ? "Save draft" : "Saved"}</Button>
              {["failed", "needs_review"].includes(row.status) && !providerHint && <Button disabled={pending} onClick={() => run(() => retryImport(row.id))}><RotateCw className="h-4 w-4" />Read again</Button>}
              <Button onClick={() => setReplace(true)}>Replace file</Button>
              <Button variant="danger" onClick={() => { setWhy(""); setReject(true); }}><Trash2 className="h-4 w-4" />Reject</Button>
              <span className="text-xs text-muted">Version {version}{dirty && " · unsaved changes"}</span>
            </div>
          )}
          {!reading && <Issues issues={issues} />}
          <DraftEditor draft={draft} upd={upd} readOnly={!editable} issueAt={issueAt} />
          {editable && <MatchAndConfirm row={row} draft={draft} version={version} dirty={dirty} isBoss={isBoss} canSeeProfit={canSeeProfit} saveFirst={async () => {
            const r = await saveImportDraft(row.id, version, draft);
            if (r.ok && r.data) { setVersion(r.data.version); setDirty(false); return r.data.version; }
            throw new Error(r.ok ? "Could not save" : r.error);
          }} />}
        </section>
      </div>

      <TicketUploadDialog open={replace} onClose={() => setReplace(false)} replaces={row.id} scope={{ case_id: row.case_id ?? undefined, customer_id: row.customer_id ?? undefined }} />
      <Dialog open={reject} onClose={() => setReject(false)} title="Reject this import?"
        footer={<><Button onClick={() => setReject(false)}>Keep it</Button>
          <Button variant="danger" disabled={pending || !why.trim()} onClick={() => run(() => rejectImport(row.id, why), { then: () => { setReject(false); router.push("/imports"); } })}>Reject</Button></>}>
        <p className="mb-3 text-[13px] text-muted">Nothing is deleted: the file and what was read stay on record, private.</p>
        <Field label="Reason" required><input className="field" autoFocus value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Not a ticket; wrong customer; already entered" /></Field>
      </Dialog>
    </div>
  );
}
