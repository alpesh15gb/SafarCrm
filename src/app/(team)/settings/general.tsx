"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, Field, cx } from "@/components/ui";
import { useAction } from "@/components/client";
import { removeLogo, saveSettings, setMaxStart } from "@/actions/settings";
import type { S } from "./types";

/** The agency logo: printed at the top of estimates, invoices and receipts (owner, 2026-11-18). */
function LogoCard({ logo }: { logo: string | null }) {
  const { run, pending } = useAction();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const upload = async (f: File) => {
    setBusy(true); setMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", f); fd.append("target", "logo");
      const r = await fetch("/api/upload", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      setMsg(r.ok ? { ok: true, text: "Logo uploaded. It now shows on estimates, invoices and receipts." } : { ok: false, text: j.error ?? "Upload failed. Try again." });
      if (r.ok) router.refresh();
    } finally { setBusy(false); if (input.current) input.current.value = ""; }
  };
  return (
    <Card title="Logo" sub="Printed at the top of every estimate, invoice and receipt">
      <div className="flex flex-wrap items-center gap-4">
        <div className="flex h-20 w-44 items-center justify-center rounded-lg border border-dashed border-line bg-gray-50 p-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- an inline data: URL */}
          {logo ? <img src={logo} alt="Agency logo" className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-muted">No logo yet</span>}
        </div>
        <div className="space-y-2">
          <input ref={input} type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
          <div className="flex gap-2">
            <Button variant="primary" disabled={busy} onClick={() => input.current?.click()}>{busy ? "Uploading…" : logo ? "Change logo" : "Upload logo"}</Button>
            {logo && <Button disabled={pending || busy} onClick={() => run(() => removeLogo(), { then: () => router.refresh() })}>Remove</Button>}
          </div>
          <p className="text-xs text-muted">PNG or JPG, up to 1 MB. A wide logo on a white or clear background prints best.</p>
        </div>
      </div>
      {msg && <p className={cx("mt-3 text-[13px]", msg.ok ? "text-emerald-700" : "text-red-600")}>{msg.text}</p>}
    </Card>
  );
}

export function GeneralTab({ settings, nextMax, logo }: { settings: S; nextMax: number; logo: string | null }) {
  const { run, pending } = useAction();
  const [v, setV] = useState({ agency_name: String(settings.agency_name ?? ""), agency_phone: String(settings.agency_phone ?? ""), agency_email: String(settings.agency_email ?? ""), agency_address: String(settings.agency_address ?? ""), app_url: String(settings.app_url ?? "") });
  const [start, setStart] = useState(String(nextMax));
  // printed on estimates, invoices and receipts
  const [d, setD] = useState({
    agency_gstin: String(settings.agency_gstin ?? ""), agency_pan: String(settings.agency_pan ?? ""), bank_details: String(settings.bank_details ?? ""),
    upi_id: String(settings.upi_id ?? ""), invoice_prefix: String(settings.invoice_prefix ?? "INV"), estimate_valid_days: String(settings.estimate_valid_days ?? 2),
  });
  return (
    <div className="grid max-w-4xl gap-4 lg:grid-cols-2">
      <Card title="Agency">
        <div className="space-y-3">
          <Field label="Agency name"><input className="field" value={v.agency_name} onChange={(e) => setV({ ...v, agency_name: e.target.value })} /></Field>
          <Field label="Phone"><input className="field" value={v.agency_phone} onChange={(e) => setV({ ...v, agency_phone: e.target.value })} /></Field>
          <Field label="Email"><input className="field" value={v.agency_email} onChange={(e) => setV({ ...v, agency_email: e.target.value })} /></Field>
          <Field label="Address"><textarea className="field" value={v.agency_address} onChange={(e) => setV({ ...v, agency_address: e.target.value })} /></Field>
          <Field label="Web address of this CRM" hint="Used in share links and portal invitations, e.g. https://crm.youragency.in"><input className="field" value={v.app_url} onChange={(e) => setV({ ...v, app_url: e.target.value })} /></Field>
          <div className="flex justify-end"><Button variant="primary" disabled={pending} onClick={() => run(() => saveSettings(v))}>Save</Button></div>
        </div>
      </Card>
      <LogoCard logo={logo} />
      <Card title="MAX ID numbering">
        <p className="mb-3 text-[13px] text-muted">The next case will be <b className="font-mono text-ink">MAX-{nextMax}</b>. You can move the starting number forward (for example to continue from your old register). Numbers are never reused or edited.</p>
        <div className="flex gap-2">
          <input className="field !w-40 font-mono" inputMode="numeric" value={start} onChange={(e) => setStart(e.target.value.replace(/\D/g, ""))} />
          <Button disabled={pending || Number(start) === nextMax} onClick={() => run(() => setMaxStart(Number(start)))}>Set next number</Button>
        </div>
      </Card>
      <Card title="Estimates and invoices" sub="Printed on every estimate, invoice and receipt" className="lg:col-span-2">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="GSTIN" hint="Leave empty if the agency is not registered for GST."><input className="field font-mono uppercase" value={d.agency_gstin} onChange={(e) => setD({ ...d, agency_gstin: e.target.value.toUpperCase() })} placeholder="36ABCDE1234F1Z5" /></Field>
          <Field label="PAN"><input className="field font-mono uppercase" value={d.agency_pan} onChange={(e) => setD({ ...d, agency_pan: e.target.value.toUpperCase() })} /></Field>
          <Field label="Bank details" hint="Shown under “How to pay”. Account name, number, IFSC, bank and branch.">
            <textarea className="field min-h-20" value={d.bank_details} onChange={(e) => setD({ ...d, bank_details: e.target.value })} placeholder={"Max Travel\nA/c 1234567890\nIFSC HDFC0001234, HDFC Bank, Secunderabad"} />
          </Field>
          <div className="space-y-3">
            <Field label="UPI ID"><input className="field font-mono" value={d.upi_id} onChange={(e) => setD({ ...d, upi_id: e.target.value })} placeholder="maxtravel@hdfcbank" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Invoice number starts with" hint="e.g. INV/26-27/0001"><input className="field font-mono uppercase" maxLength={8} value={d.invoice_prefix} onChange={(e) => setD({ ...d, invoice_prefix: e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "") })} /></Field>
              <Field label="Estimate valid for (days)"><input className="field" inputMode="numeric" value={d.estimate_valid_days} onChange={(e) => setD({ ...d, estimate_valid_days: e.target.value.replace(/\D/g, "") })} /></Field>
            </div>
          </div>
        </div>
        <div className="mt-3 flex justify-end">
          <Button variant="primary" disabled={pending}
            onClick={() => run(() => saveSettings({ ...d, invoice_prefix: d.invoice_prefix || "INV", estimate_valid_days: Math.min(60, Math.max(1, Number(d.estimate_valid_days) || 2)) }))}>Save</Button>
        </div>
      </Card>
    </div>
  );
}
