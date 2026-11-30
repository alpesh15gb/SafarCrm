import Link from "next/link";
import { Globe } from "lucide-react";
import { requireTeam } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Badge, Card, Chips, Empty, LinkButton, PageHeader, Pager, Person, Table } from "@/components/ui";
import { SearchBox } from "@/components/list-tools";
import { fdatetime, prettyPhone } from "@/lib/format";
import { kindLabels, type ActivityKind } from "@/lib/website-activity";

export const metadata = { title: "Website" };
const PER_PAGE = 30;
type Row = { id: string; name: string | null; email: string | null; phone: string | null; signedIn: boolean; status: string; lastKind: ActivityKind | null; lastActivityAt: string; matchedCustomerId: string | null; kinds: Partial<Record<ActivityKind, number>> };
const STATUS: Record<string, { label: string; tone: "coral" | "amber" | "green" }> = { NEW: { label: "New", tone: "coral" }, FOLLOWING_UP: { label: "Following up", tone: "amber" }, DONE: { label: "Done", tone: "green" } };

export default async function WebsitePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireTeam();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const sb = await createClient();
  const { data } = await sb.rpc("website_visitor_list", {
    p_env: sp.env === "test" ? "test" : "live", p_status: sp.status || null, p_kind: sp.kind || null, p_search: sp.q || null, p_limit: PER_PAGE, p_offset: (page - 1) * PER_PAGE,
  });
  const rows = ((data ?? []) as { total: number; visitor: Row }[]);
  const count = Number(rows[0]?.total ?? 0);
  const filtered = Boolean(sp.status || sp.kind || sp.q);
  return (
    <>
      <PageHeader title="Website" sub={`Max AI chats, enquiries, unfinished bookings and bookings from maxtravel.in · ${count} visitors`} />
      <div className="mb-3 space-y-2">
        <SearchBox placeholder="Name, email or mobile" />
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <Chips param="kind" current={sp.kind} base={sp} allLabel="All activity" items={(Object.keys(kindLabels) as ActivityKind[]).map((value) => ({ value, label: kindLabels[value] }))} />
          <Chips param="status" current={sp.status} base={sp} allLabel="Any status" items={Object.entries(STATUS).map(([value, s]) => ({ value, label: s.label }))} />
          <Chips param="env" current={sp.env} base={sp} allLabel="Live website" items={[{ value: "test", label: "Test website" }]} />
        </div>
      </div>
      <Card pad={false}>
        {rows.length === 0 ? (
          filtered ? <Empty text="No visitors match." action={<LinkButton href="/website">Clear filters</LinkButton>} />
            : <Empty icon={Globe} text="No website activity yet. Chats, enquiries and bookings from maxtravel.in appear here." />
        ) : (
          <Table head={["Visitor", "Contact", "Latest", "Activity", "Status"]}>
            {rows.map(({ visitor: v }) => (
              <tr key={v.id} className="relative">
                <td data-label="Visitor" className="font-medium">
                  <Link href={`/website/${v.id}`} className="after:absolute after:inset-0"><Person name={v.name ?? "Website visitor"} sub={v.signedIn ? "Signed in" : v.name ? undefined : "Not signed in"} size="md" /></Link>
                </td>
                <td data-label="Contact" className="text-[13px]">{v.phone ? prettyPhone(v.phone) : null}{v.phone && v.email ? <br /> : null}{v.email ?? (!v.phone ? <span className="text-muted">Not shared</span> : null)}</td>
                <td data-label="Latest" className="whitespace-nowrap text-[13px]">{v.lastKind ? kindLabels[v.lastKind] : "—"}<br /><span className="text-muted">{fdatetime(v.lastActivityAt)}</span></td>
                <td data-label="Activity"><span className="flex flex-wrap justify-end gap-1 md:justify-start">
                  {(Object.entries(v.kinds) as [ActivityKind, number][]).map(([kind, n]) => <Badge key={kind} tone={kind === "booking" ? "green" : kind === "chat" ? "blue" : kind === "enquiry" ? "grey" : "amber"}>{kindLabels[kind]}{n > 1 ? ` ×${n}` : ""}</Badge>)}
                  {v.matchedCustomerId && <Badge tone="coral">Existing customer</Badge>}
                </span></td>
                <td data-label="Status"><Badge dot tone={STATUS[v.status]?.tone ?? "coral"}>{STATUS[v.status]?.label ?? v.status}</Badge></td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Pager page={page} perPage={PER_PAGE} total={count} base={sp} />
    </>
  );
}
