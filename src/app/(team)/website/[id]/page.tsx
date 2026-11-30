import Link from "next/link";
import { notFound } from "next/navigation";
import { Bot, CalendarClock, CreditCard, FileQuestion, Plane, UserRound } from "lucide-react";
import { requireTeam } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Badge, Card, IconChip, KV, PageHeader, btnClass } from "@/components/ui";
import { fdatetime, inr, prettyPhone, waWebLink } from "@/lib/format";
import { kindLabels, tripLine, type ActivityKind } from "@/lib/website-activity";
import { FollowUp } from "./follow-up";

export const metadata = { title: "Website visitor" };
type Activity = { id: string; kind: ActivityKind; occurredAt: string; data: Record<string, unknown> };
const ICONS = { chat: Bot, enquiry: FileQuestion, checkout_abandoned: CalendarClock, payment_incomplete: CreditCard, booking: Plane } as const;
const TONE = { chat: "blue", enquiry: "grey", checkout_abandoned: "amber", payment_incomplete: "amber", booking: "green" } as const;
const rupees = (minor: unknown) => (typeof minor === "number" ? inr(minor / 100) : null);
const str = (value: unknown) => (typeof value === "string" && value ? value : null);

function Body({ a }: { a: Activity }) {
  const d = a.data;
  if (a.kind === "chat") {
    const lines = Array.isArray(d.messages) ? (d.messages as { role: string; text: string; at: string }[]) : [];
    return (
      <div className="space-y-2">
        {str(d.page) && <p className="text-xs text-muted">Started on {str(d.page)}</p>}
        {lines.map((line, i) => (
          <div key={i} className={line.role === "customer" ? "flex justify-end" : "flex justify-start"}>
            <p className={line.role === "customer"
              ? "max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-navy px-3 py-2 text-sm text-white"
              : "max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-bl-sm bg-gray-100 px-3 py-2 text-sm"}>
              <span className="mb-0.5 block text-[11px] opacity-70">{line.role === "customer" ? "Customer" : "Max AI"}</span>{line.text}
            </p>
          </div>
        ))}
      </div>
    );
  }
  if (a.kind === "enquiry") {
    const r = (d.request ?? {}) as Record<string, unknown>;
    const children = Array.isArray(r.childAges) && r.childAges.length ? (r.childAges as number[]).join(", ") : null;
    return <KV cols={3} items={[["Reference", str(d.reference)], ["Service", str(d.service)], ["Destination", str(r.destination)], ["When", str(r.travelWindow)],
      ["Adults", typeof r.adults === "number" ? r.adults : null], ["Child ages", children], ["From", str(r.departureCity)], ["Notes", str(r.notes)]]} />;
  }
  if (a.kind === "checkout_abandoned") return <KV cols={3} items={[["Trip", tripLine(d.trip)], ["Reached", "Price review"], ["Reviewed total", rupees(d.reviewedTotalMinor)]]} />;
  const refunds = Array.isArray(d.refunds) ? (d.refunds as { status: string; amountMinor: number }[]) : [];
  const cancellations = Array.isArray(d.cancellations) ? (d.cancellations as { status: string; partial: boolean }[]) : [];
  return <KV cols={3} items={[["Reference", str(d.reference)], ["Trip", tripLine(d.trip)], ["Booking status", str(d.status)],
    ["Payment", str(d.paymentStatus)], ["Total", rupees(d.totalMinor)], ["Travellers", typeof d.travellers === "number" ? d.travellers : null],
    ["Cancellation", cancellations.length ? cancellations.map((c) => `${c.partial ? "Partial: " : ""}${c.status.toLowerCase()}`).join(", ") : null],
    ["Refunds", refunds.length ? refunds.map((r) => `${r.status.toLowerCase()} ${rupees(r.amountMinor)}`).join(", ") : null]]} />;
}

export default async function WebsiteVisitorPage({ params }: { params: Promise<{ id: string }> }) {
  await requireTeam();
  const { id } = await params;
  const sb = await createClient();
  const { data: v } = await sb.from("website_visitors")
    .select("id, source_environment, name, email, phone, email_verified, phone_verified, signed_in, matched_customer_id, status, assigned_to, internal_note, first_seen_at, last_activity_at, version")
    .eq("id", id).maybeSingle();
  if (!v) notFound();
  const [{ data: feed }, { data: team }, { data: customer }] = await Promise.all([
    sb.rpc("website_activity_feed", { p_visitor: id }),
    sb.from("profiles").select("id, full_name").in("role", ["boss", "staff"]).eq("active", true).order("full_name"),
    v.matched_customer_id ? sb.from("customers").select("id, code, full_name").eq("id", v.matched_customer_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const activity = (feed ?? []) as Activity[];
  return (
    <>
      <PageHeader back={{ href: "/website", label: "Website" }} title={v.name ?? "Website visitor"}
        sub={`${v.source_environment === "test" ? "Test website · " : ""}First seen ${fdatetime(v.first_seen_at)} · last active ${fdatetime(v.last_activity_at)}`}
        action={v.phone ? <a className={btnClass("secondary")} href={waWebLink(v.phone)} target="_blank" rel="noreferrer">WhatsApp</a> : undefined} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-3">
          {activity.length === 0 && <Card><p className="text-muted">No activity recorded.</p></Card>}
          {activity.map((a) => (
            <Card key={a.id} title={<span className="flex items-center gap-2"><IconChip icon={ICONS[a.kind]} tone={TONE[a.kind]} />{kindLabels[a.kind]}</span>} sub={fdatetime(a.occurredAt)}>
              <Body a={a} />
            </Card>
          ))}
        </div>
        <div className="space-y-3">
          <Card title="Contact" icon={UserRound}>
            <KV cols={2} items={[["Name", v.name],
              ["Mobile", v.phone ? <>{prettyPhone(v.phone)} {v.phone_verified ? <Badge tone="green">Verified</Badge> : <Badge>Unverified</Badge>}</> : null],
              ["Email", v.email ? <>{v.email} {v.email_verified ? <Badge tone="green">Verified</Badge> : <Badge>Unverified</Badge>}</> : null],
              ["Account", v.signed_in ? "Signed in on the website" : "Not signed in"]]} />
            {!v.phone && !v.email && <p className="mt-2 text-sm text-muted">No contact details shared yet.</p>}
            {customer && <p className="mt-3 text-sm">Same phone or email as <Link className="font-medium text-coral-dark underline" href={`/customers/${customer.id}`}>{customer.full_name} ({customer.code})</Link></p>}
          </Card>
          <Card title="Follow-up">
            <FollowUp id={v.id} version={v.version} status={v.status} assignedTo={v.assigned_to} note={v.internal_note} team={team ?? []} />
          </Card>
        </div>
      </div>
    </>
  );
}
