import "server-only";
import { getMe } from "./auth";
import { createClient } from "./supabase/server";
import { allRows } from "./supabase/all-rows";
import { monthRange, todayIST } from "./format";
import { CASE_TABS, FOLLOW_UP_STAGES, type CaseTab } from "./case-tabs";

export const PER_PAGE = 25;
export type SP = Record<string, string | undefined>;

/** Runs a list query either for one page, or (exports) for every row, 1,000 at a time (the API's row cap). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchRows<T>(make: () => any, page: number, all: boolean): Promise<{ rows: T[]; count: number }> {
  if (!all) {
    const { data, count, error } = await make().range((page - 1) * PER_PAGE, page * PER_PAGE - 1);
    if (error) throw error;
    return { rows: (data ?? []) as T[], count: count ?? 0 };
  }
  const rows: T[] = [];
  let count = 0;
  for (let from = 0; ; from += 1000) {
    const { data, count: c, error } = await make().range(from, from + 999);
    if (error) throw error;
    rows.push(...((data ?? []) as T[]));
    count = c ?? rows.length;
    if ((data ?? []).length < 1000) break;
  }
  return { rows, count };
}

/** Looks rows up by id in small batches: a long id list in one request is rejected by the gateway (URL too long). */
export async function byIds<T>(ids: string[], run: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await run(ids.slice(i, i + 100));
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
  }
  return out;
}

export type CaseRow = {
  id: string; max_id: string; title: string; status: string; travel_start: string | null; travel_end: string | null;
  destination: string | null; created_at: string; assigned_to: string | null; starred: boolean;
  customer: { id: string; full_name: string; mobile: string } | null;
  staff: { full_name: string } | null;
  lines: { service: string; status: string }[];
  money?: { billed: number; received: number; due: number; profit: number | null; margin: number | null; sale: number };
};

/** One page of cases (or all of them). tabs: also count what each tab of the list holds under the same filters. */
export async function listCases(sp: SP, all = false, tabs = false) {
  const sb = await createClient();
  const page = Math.max(1, Number(sp.page) || 1);
  const money = (await getMe())?.role === "boss";
  const sel = `id, max_id, title, status, travel_start, travel_end, destination, created_at, assigned_to, starred,
    customer:customers!cases_customer_id_fkey(id, full_name, mobile), staff:profiles!cases_assigned_to_fkey(full_name),
    lines:v_operational_bookings${sp.service ? "!inner" : ""}(service, status)`;
  // "what the case needs next" filter: the ids come from the database (open cases only), then the usual filters apply
  let workIds: string[] | null = null;
  if (sp.work) {
    const { data } = await sb.rpc("cases_by_work", { p_kind: sp.work });
    workIds = ((data ?? []) as unknown as string[]).map(String);
  }
  // quick chips (owner, 2026-11-18): the few questions the office asks of 50 open cases
  let quickIds: string[] | null = null;
  if (sp.quick === "attention") quickIds = await attentionCaseIds();
  else if (sp.quick === "active") {
    // the cases on the dashboard: trip not over yet, or the client still owes money (owner, 2026-11-18)
    quickIds = await activeCaseIds();
  }
  else if (money && sp.quick === "payment") {
    quickIds = (await allRows<{ case_id: string }>(() => sb.from("v_case_money").select("case_id").gt("due", 0.009).order("case_id"))).map((r) => r.case_id);
  } else if (sp.quick === "visa") {
    const visas = await allRows<{ case_id: string }>(() => sb.from("v_operational_bookings").select("case_id").eq("service", "visa").eq("status", "pending").order("id"));
    quickIds = Array.from(new Set(visas.map((r) => r.case_id)));
  }
  // a number clicked in the dashboard's Running cases boxes (?box=flight.ticketed …): exactly the cases it counted
  if (sp.box) {
    const { loadCaseOverview } = await import("./case-overview-data");
    quickIds = (await loadCaseOverview()).ids[sp.box] ?? [];
  }
  // both lists together, sent in the request body (cases_by_ids): in the web address a few hundred ids are refused, and
  // the list used to be cut at 300 without saying so
  const inWork = workIds && new Set(workIds);
  const ids = quickIds && inWork ? quickIds.filter((id) => inWork.has(id)) : quickIds ?? workIds;
  // the search also finds cases by the customer's name or mobile (looked up first; the case query then matches their ids)
  const term = (sp.q ?? "").replace(/[,()%]/g, "").trim();
  let custIds: string[] = [];
  if (term.length >= 2) {
    const phone = term.replace(/\D/g, "");
    const { data } = await sb.from("customers").select("id")
      .or(phone.length >= 4 ? `full_name.ilike.%${term}%,mobile.ilike.%${phone}%` : `full_name.ilike.%${term}%`).limit(40);
    custIds = (data ?? []).map((c) => c.id as string);
  }
  const make = (status = sp.status) => {
  let q = ids ? sb.rpc("cases_by_ids", { p_ids: ids }, { count: "exact" }).select(sel) : sb.from("cases").select(sel, { count: "exact" });
  if (sp.quick === "starred") q = q.eq("starred", true);
  if (sp.quick === "week") q = q.gte("travel_start", todayIST()).lte("travel_start", todayIST(7));
  if (status === "open") q = q.not("status", "in", "(completed,cancelled)");
  else if (status === "followup") q = q.in("status", FOLLOW_UP_STAGES);
  else if (status && status !== "all") q = q.eq("status", status);
  if (sp.service) q = q.eq("lines.service", sp.service);
  if (sp.staff) q = q.eq("assigned_to", sp.staff);
  if (sp.customer) q = q.eq("customer_id", sp.customer);
  if (sp.date === "upcoming") q = q.gte("travel_start", todayIST()).lte("travel_start", todayIST(30));
  if (sp.date === "travelling") q = q.lte("travel_start", todayIST()).gte("travel_end", todayIST());
  if (sp.date === "this_month" || sp.date === "last_month") {
    const r = monthRange(sp.date === "this_month" ? 0 : -1);
    q = q.gte("created_at", r.from + "T00:00:00+05:30").lte("created_at", r.to + "T23:59:59+05:30");
  }
  if (sp.q) {
    const t = term;
    // "1012" or "MAX-1012" is a MAX ID; anything else is matched as typed
    const idLike = /^(max)?[\s-]?\d+$/i.test(t) ? t.replace(/\D/g, "") : t;
    q = q.or([`title.ilike.%${t}%`, `max_id.ilike.%${idLike}%`, `destination.ilike.%${t}%`,
      ...(custIds.length ? [`customer_id.in.(${custIds.join(",")})`] : [])].join(","));
  }
  // the boss's starred cases always come first; open cases then by nearest travel date (what needs doing soonest),
  // anything else newest first
  q = q.order("starred", { ascending: false });
  const byTravel = sp.date === "upcoming" || sp.quick === "week" || ["open", "followup", "booked"].includes(status ?? "");
  q = byTravel ? q.order("travel_start", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false }) : q.order("created_at", { ascending: false });
  return q.order("id");
  };
  // counted with a one-row page, not a HEAD request: that would put the id list back into the web address
  const [{ rows, count }, ...counted] = await Promise.all([
    fetchRows<CaseRow>(() => make(), page, all),
    ...(tabs ? CASE_TABS : []).map(async (t) => {
      const { count: n, error } = await make(t.value).range(0, 0);
      if (error) throw error;
      return [t.value, n ?? 0] as const;
    }),
  ]);
  const tabCounts = Object.fromEntries(counted) as Partial<Record<CaseTab, number>>;
  if (money && rows.length) {
    const m = await byIds(rows.map((r) => r.id), (ids) => sb.from("v_case_money").select("case_id, billed, received, due, profit, margin, sale").in("case_id", ids));
    const byId = new Map(m.map((x) => [x.case_id, x]));
    rows.forEach((r) => (r.money = byId.get(r.id) as CaseRow["money"]));
  }
  return { rows, count, page, tabCounts };
}

/** End of today in IST, as an instant: alerts due before it "need attention". */
export function endOfTodayIST() {
  return new Date(`${todayIST(1)}T00:00:00+05:30`).toISOString();
}

/** Cases with an open alert due today or earlier (alerts replaced tasks, owner 2026-11-18). Row-level security
 *  keeps it to what this person may see. */
export async function attentionCaseIds() {
  const sb = await createClient();
  const due = await allRows<{ case_id: string }>(() => sb.from("tasks").select("case_id").neq("status", "done").lt("due_at", endOfTodayIST()).not("case_id", "is", null).order("id"));
  return Array.from(new Set(due.map((r) => r.case_id)));
}

/** The cases the dashboard shows (owner, 2026-11-18): until the trip is over, then only while the client owes money. */
export async function activeCaseIds() {
  const sb = await createClient();
  return (await allRows<{ case_id: string }>(() => sb.rpc("dashboard_case_ids").order("case_id"))).map((r) => r.case_id);
}

/** The open alerts on these cases, soonest first: the list shows the first one and how many more are due. */
export async function alertsForCases(ids: string[]) {
  if (!ids.length) return new Map<string, { title: string; due_at: string | null }[]>();
  const sb = await createClient();
  const rows = await byIds(ids, (chunk) => sb.from("tasks").select("case_id, title, due_at").neq("status", "done").in("case_id", chunk).order("due_at", { nullsFirst: true }));
  const m = new Map<string, { title: string; due_at: string | null }[]>();
  (rows as { case_id: string; title: string; due_at: string | null }[]).forEach((r) => m.set(r.case_id, [...(m.get(r.case_id) ?? []), r]));
  return m;
}

export async function listCustomers(sp: SP, all = false) {
  const sb = await createClient();
  const page = Math.max(1, Number(sp.page) || 1);
  const make = () => {
  let q = sb.from("customers").select("id, code, full_name, customer_type, mobile, email, city, tags, passport_expiry, dob, lead_source, created_at, family:families(name), staff:profiles!customers_assigned_to_fkey(full_name), cases:cases!cases_customer_id_fkey(count)", { count: "exact" });
  // "Family" means "belongs to a family" (set on the Family tab), whatever the old customer-type field says
  if (sp.type === "family") q = q.not("family_id", "is", null);
  else if (sp.type === "individual") q = q.eq("customer_type", "individual").is("family_id", null);
  else if (sp.type) q = q.eq("customer_type", sp.type);
  if (sp.tag) q = q.contains("tags", [sp.tag]);
  if (sp.staff) q = q.eq("assigned_to", sp.staff);
  if (sp.passport === "expiring") q = q.lte("passport_expiry", todayIST(183));
  if (sp.q) {
    const t = sp.q.replace(/[,()%]/g, "").trim();
    const digits = t.replace(/\D/g, "");
    // a number could be part of a mobile or a customer code (C-0012), so look in both
    q = q.or([`full_name.ilike.%${t}%`, `code.ilike.%${t}%`, `email.ilike.%${t}%`, `city.ilike.%${t}%`, `company_name.ilike.%${t}%`,
      ...(digits.length >= 4 ? [`mobile.ilike.%${digits}%`, `alt_mobile.ilike.%${digits}%`, `whatsapp.ilike.%${digits}%`] : [])].join(","));
  }
  return q.order(sp.passport === "expiring" ? "passport_expiry" : "full_name").order("id");
  };
  const { rows, count } = await fetchRows<Record<string, unknown>>(make, page, all);
  return { rows: rows as unknown as {
    id: string; code: string; full_name: string; customer_type: string; mobile: string; email: string | null; city: string | null; tags: string[];
    passport_expiry: string | null; dob: string | null; lead_source: string | null; created_at: string;
    family: { name: string } | null; staff: { full_name: string } | null; cases: { count: number }[];
  }[], count, page };
}

export async function listSuppliers(sp: SP, all = false) {
  const sb = await createClient();
  const page = Math.max(1, Number(sp.page) || 1);
  const make = () => {
  let q = sb.from("suppliers").select("id, name, supplier_type, services, status, contact_person, mobile, city, terms, credit_days", { count: "exact" });
  if (sp.type) q = q.eq("supplier_type", sp.type);
  if (sp.status) q = q.eq("status", sp.status);
  if (sp.service) q = q.contains("services", [sp.service]);
  if (sp.q) q = q.ilike("name", `%${sp.q.replace(/[,()%]/g, "").trim()}%`);
  return q.order("name").order("id");
  };
  type Sup = { id: string; name: string; supplier_type: string; services: string[]; status: string; contact_person: string | null; mobile: string | null; city: string | null; terms: string; credit_days: number };
  const { rows, count } = await fetchRows<Sup>(make, page, all);
  const bal = rows.length ? await byIds(rows.map((r) => r.id), (ids) => sb.from("v_supplier_balance").select("supplier_id, payable, paid").in("supplier_id", ids)) : [];
  const b = new Map(bal.map((x) => [x.supplier_id, x]));
  return { rows: rows.map((r) => ({ ...r, payable: Number(b.get(r.id)?.payable ?? 0), paid: Number(b.get(r.id)?.paid ?? 0) })), count, page };
}
