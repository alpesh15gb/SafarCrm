import { cookies } from "next/headers";
import { requireTeam } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Shell } from "@/components/shell/shell";
import { NAV_COOKIE } from "@/lib/constants";

export default async function TeamLayout({ children }: { children: React.ReactNode }) {
  const me = await requireTeam();
  const sb = await createClient();
  const [{ data: staff }, { data: settings }, cases, jar] = await Promise.all([
    sb.from("profiles").select("id, full_name, role").in("role", ["boss", "staff"]).eq("active", true).order("role").order("full_name"),
    sb.from("settings").select("agency_name").eq("id", 1).single(),
    sb.from("cases").select("id", { count: "exact", head: true }).not("status", "in", "(completed,cancelled)"),
    cookies(),
  ]);
  return (
    <Shell
      me={me}
      staff={staff ?? []}
      agency={settings?.agency_name ?? "Safar CRM"}
      counts={{ cases: cases.count ?? 0 }}
      navCollapsed={jar.get(NAV_COOKIE)?.value === undefined ? null : jar.get(NAV_COOKIE)?.value === "1"}
    >
      {children}
    </Shell>
  );
}
