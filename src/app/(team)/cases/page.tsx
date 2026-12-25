import Link from "next/link";
import { Download, KanbanSquare, List } from "lucide-react";
import { requireTeam } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { alertsForCases, endOfTodayIST, listCases, PER_PAGE, type SP } from "@/lib/queries";
import { Card, Chips, Empty, LossDot, Money, PageHeader, Pager, Person, ServiceIcon, StatusBadge, Table, LinkButton, cx } from "@/components/ui";
import { CaseBoard, type BoardCase } from "./board";
import { NewButton, SearchBox } from "@/components/list-tools";
import { CaseStar } from "@/components/case-star";
import { SERVICES, SERVICE_LABEL, STATUS_LABEL } from "@/lib/constants";
import { CASE_TABS, FOLLOW_UP_STAGES, shownStatus, tabOf } from "@/lib/case-tabs";
import { fdate, fdatetime } from "@/lib/format";
import { BOX_LABEL } from "@/lib/case-overview";

export const metadata = { title: "Cases" };

export default async function CasesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const me = await requireTeam();
  const sp = await searchParams;
  const sb = await createClient();
  const board = sp.view === "board";
  // the list opens on the cases to follow up; booked ones have their own tab (owner, 2026-12-25)
  const status = shownStatus(sp);
  const listSp: SP = { ...sp, status };
  const base: SP = board ? sp : listSp;   // the filters below keep the tab you are on
  const [{ rows, count, page, tabCounts }, { data: staff }] = await Promise.all([
    board ? boardCases(sp) : listCases(listSp, false, true),
    sb.from("profiles").select("id, full_name").in("role", ["boss", "staff"]).eq("active", true).order("full_name"),
  ]);
  // open alerts per case (automatic reminders; tasks were removed, owner 2026-11-18)
  const alerts = await alertsForCases(rows.map((r) => r.id));
  const dueBy = endOfTodayIST();
  const boss = me.role === "boss";
  const qs = new URLSearchParams(Object.entries(base).filter(([k, v]) => v && k !== "page" && k !== "view") as [string, string][]).toString();
  const tabHref = (t: string) => `/cases?${new URLSearchParams(Object.entries({ ...sp, status: t, page: undefined, view: undefined }).filter(([, x]) => x) as [string, string][])}`;
  const viewHref = (v: string) => `/cases?${new URLSearchParams(Object.entries({ ...sp, view: v, page: undefined, ...(v === "board" ? { status: undefined } : {}) }).filter(([, x]) => x) as [string, string][])}`;
  const filtered = Object.keys(sp).some((k) => !["page", "view", "status"].includes(k) && sp[k]);

  return (
    <>
      <PageHeader
        title="Cases"
        sub={`${count} ${board ? "on the board" : "found"}`}
        action={
          <>
            <div className="inline-flex rounded-[10px] bg-gray-200/60 p-0.5">
              {[{ v: "list", l: "List", I: List }, { v: "board", l: "Board", I: KanbanSquare }].map(({ v, l, I }) => (
                <Link key={v} href={viewHref(v)} scroll={false}
                  className={cx("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[13px] font-medium transition-all", (board ? "board" : "list") === v ? "bg-white text-ink shadow-[0_1px_3px_rgba(16,24,40,0.12)]" : "text-muted hover:text-ink")}>
                  <I className="h-4 w-4" />{l}
                </Link>
              ))}
            </div>
            <NewButton kind="case" label="New case" />
          </>
        }
      />
      {/* booked cases apart from the ones still to follow up; the numbers follow the filters below */}
      {!board && (
        <nav aria-label="Cases by stage" className="mb-4 flex gap-1 overflow-x-auto border-b border-line">
          {CASE_TABS.map((t) => {
            const on = tabOf(status) === t.value;
            return (
              <Link key={t.value} href={tabHref(t.value)} scroll={false} aria-current={on ? "page" : undefined}
                className={cx("inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-[13px] font-medium transition-colors", on ? "border-coral text-ink" : "border-transparent text-muted hover:text-ink")}>
                {t.label}
                <span className={cx("rounded-full px-1.5 text-[11px] font-semibold tabular", on ? "bg-coral-soft text-coral-dark" : "bg-gray-100 text-muted")}>{tabCounts?.[t.value] ?? 0}</span>
              </Link>
            );
          })}
        </nav>
      )}
      <div className="mb-4 space-y-2.5">
        <SearchBox placeholder="Search by MAX ID, customer, mobile or place" clears="status" />
        {/* the questions asked most of a long list, one tap each (owner, 2026-11-18) */}
        <Chips param="quick" current={sp.quick} base={base} allLabel="Everything" items={[
          { value: "starred", label: "⭐ Starred" }, { value: "active", label: "Active" }, { value: "attention", label: "Needs attention" },
          { value: "week", label: "Travelling this week" }, ...(boss ? [{ value: "payment", label: "Payment due" }] : []), { value: "visa", label: "Visa pending" },
        ]} />
        {/* opened from a number on the dashboard: say which, with a way back to the whole list */}
        {sp.box && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] bg-sky-50 px-3 py-2 text-[13px] text-sky-900">
            <span>Showing <b className="font-semibold">{BOX_LABEL[sp.box] ?? "cases from the dashboard"}</b> (active cases, from the dashboard)</span>
            <Link href={`?${new URLSearchParams(Object.entries(base).filter(([k, v]) => v && k !== "box" && k !== "page") as [string, string][])}`} className="link">Show all cases</Link>
          </div>
        )}
        {/* the filters used now and then stay folded away until one of them is in use */}
        <details open={!!(sp.service || sp.date || sp.staff || ["enquiry", "quoted", "confirmed", "cancelled"].includes(status))} className="group">
          <summary className="inline-flex cursor-pointer select-none list-none items-center gap-1 text-[13px] font-medium text-muted hover:text-ink">
            <span className="inline-block transition-transform group-open:rotate-90">›</span> More filters
          </summary>
          <div className="mt-2.5 space-y-2.5">
            {/* one stage at a time; Booked and Completed are tabs */}
            {!board && <Chips param="status" current={status} base={sp} allLabel={null} items={[{ value: "followup", label: "All follow-up" }, ...[...FOLLOW_UP_STAGES, "cancelled"].map((s) => ({ value: s, label: STATUS_LABEL[s] }))]} />}
            <Chips param="service" current={sp.service} base={base} allLabel="All services" items={SERVICES.map((s) => ({ value: s, label: SERVICE_LABEL[s] }))} />
            <Chips param="date" current={sp.date} base={base} allLabel="Any date" items={[
              { value: "travelling", label: "Travelling now" }, { value: "upcoming", label: "Travel in next 30 days" },
              { value: "this_month", label: "Created this month" }, { value: "last_month", label: "Created last month" },
            ]} />
            {(me.role === "boss" || me.can_see_all_cases) && (
              <Chips param="staff" current={sp.staff} base={base} allLabel="All staff" items={[{ value: me.id, label: "Mine" }, ...(staff ?? []).filter((s) => s.id !== me.id).map((s) => ({ value: s.id, label: s.full_name }))]} />
            )}
            <a className="inline-flex items-center gap-1.5 text-[13px] link" href={`/api/export?export=cases&${qs}`}><Download className="h-3.5 w-3.5" />Export this list to Excel</a>
          </div>
        </details>
      </div>
      {board ? <CaseBoard cases={rows.map((r): BoardCase => ({
        id: r.id, max_id: r.max_id, title: r.title, status: r.status, travel_start: r.travel_start, destination: r.destination,
        customer: r.customer?.full_name ?? null, staff: r.staff?.full_name ?? null,
        services: Array.from(new Set(r.lines.filter((l) => l.status !== "cancelled").map((l) => l.service))),
        due: Number(r.money?.due ?? 0), sale: Number(r.money?.sale ?? 0),
        loss: me.can_see_profit && r.money?.profit != null && Number(r.money.profit) < 0,
      }))} /> : (
      <Card pad={false}>
        {rows.length === 0 ? (
          filtered ? <Empty text="No cases match these filters." action={<LinkButton href="/cases">Clear filters</LinkButton>} />
            : (tabCounts?.all ?? 0) > 0 ? <Empty text={status === "followup" ? "Nothing to follow up: every open case is booked." : "No cases here."} />
            : <Empty text="No cases yet. Create your first case." action={<NewButton kind="case" label="New case" />} />
        ) : (
          <Table head={["MAX ID", "Case", "Travel", "Services", "Owner", "Stage", "Alerts", ...(boss ? ["Due from client", "Profit"] : [])]}>
            {rows.map((r) => {
              const loss = me.can_see_profit && r.money?.profit != null && Number(r.money.profit) < 0;
              const al = alerts.get(r.id) ?? [];
              const due = al.filter((a) => !a.due_at || a.due_at < dueBy);
              const late = due.some((a) => a.due_at && new Date(a.due_at) < new Date());
              return (
                <tr key={r.id} className={cx("relative", r.starred && "bg-amber-50/40")}>
                  <td data-label="MAX ID" className="whitespace-nowrap font-mono text-[13px] font-semibold">
                    <span className="inline-flex items-center gap-1.5">
                      <CaseStar id={r.id} starred={r.starred} canStar={boss} />
                      <Link href={`/cases/${r.id}`} className="inline-flex items-center gap-1.5 after:absolute after:inset-0">
                        <LossDot show={loss} />{r.max_id}
                      </Link>
                    </span>
                  </td>
                  <td data-label="Case">
                    <div className="max-w-[320px] truncate font-medium">{r.title}</div>
                    <div className="text-xs text-muted">{r.customer?.full_name}{r.destination && ` · ${r.destination}`}</div>
                  </td>
                  <td data-label="Travel" className="whitespace-nowrap">{r.travel_start ? `${fdate(r.travel_start)}${r.travel_end ? " → " + fdate(r.travel_end) : ""}` : <span className="text-muted">—</span>}</td>
                  <td data-label="Services">
                    <span className="inline-flex gap-1">
                      {Array.from(new Set(r.lines.filter((l) => l.status !== "cancelled").map((l) => l.service))).map((s) => (
                        <span key={s} className="flex h-6 w-6 items-center justify-center rounded-md bg-gray-100 text-gray-600"><ServiceIcon service={s} className="h-3.5 w-3.5" /></span>
                      ))}
                    </span>
                  </td>
                  <td data-label="Owner" className="whitespace-nowrap"><Person name={r.staff?.full_name} size="xs" /></td>
                  <td data-label="Stage"><StatusBadge status={r.status} /></td>
                  <td data-label="Alerts" className="max-w-[240px] text-xs">
                    {due.length ? (
                      <span className={cx("flex items-start gap-1.5", late ? "text-red-700" : "text-amber-800")}>
                        <span aria-hidden className={cx("mt-1 h-2 w-2 shrink-0 rounded-full", late ? "bg-red-500" : "bg-amber-500")} />
                        <span className="min-w-0"><span className="block truncate font-medium">{due[0].title}</span>{due.length > 1 && <span className="text-muted">+{due.length - 1} more</span>}</span>
                      </span>
                    ) : al.length ? <span className="text-muted">Next: {al[0].due_at ? fdatetime(al[0].due_at) : al[0].title}</span> : <span className="text-muted">—</span>}
                  </td>
                  {boss && <td data-label="Due from client" className="text-right md:text-left">{Number(r.money?.due) > 0 ? <Money value={r.money?.due} /> : <span className="text-muted">—</span>}</td>}
                  {me.can_see_profit && <td data-label="Profit"><Money value={r.money?.profit} profit /></td>}
                </tr>
              );
            })}
          </Table>
        )}
        <Pager page={page} total={count} perPage={PER_PAGE} base={base} />
      </Card>
      )}
    </>
  );
}

/** Board: every open case, plus the 25 most recently completed. */
async function boardCases(sp: SP) {
  const base = { ...sp, page: undefined, view: undefined };
  const [open, done] = await Promise.all([listCases({ ...base, status: "open" }, true), listCases({ ...base, status: "completed" })]);
  return { rows: [...open.rows, ...done.rows], count: open.count + Math.min(done.count, 25), page: 1, tabCounts: undefined };
}
