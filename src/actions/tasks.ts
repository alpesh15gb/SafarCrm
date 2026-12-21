"use server";
import { createClient } from "@/lib/supabase/server";
import { fail, type ActionResult } from "@/lib/auth";

/** Existing MAX IDs for this customer (as payer or traveller) the user may open, so a duplicate trip isn't created. */
export async function suggestCases(customerId: string | null | undefined) {
  if (!customerId) return [];
  const sb = await createClient();
  const { data } = await sb.rpc("suggest_cases", { p_customer: customerId, p_limit: 8 });
  return (data ?? []) as { id: string; max_id: string; title: string; status: string; travel_start: string | null; relationship: string }[];
}

/** An alert on a case (an automatic reminder) ticked off. Alerts replaced the Tasks page (owner, 2026-11-18). */
export async function markAlertDone(id: string): Promise<ActionResult> {
  try {
    const sb = await createClient();
    const { data, error } = await sb.from("tasks").update({ status: "done" }).eq("id", id).select("id, case_id");
    if (error) throw error;
    if (!data?.length) return { ok: false, error: "You can't change this alert." };
    const caseId = data[0].case_id as string | null;
    if (caseId) {
      const { data: c } = await sb.from("cases").select("status, max_id").eq("id", caseId).maybeSingle();
      if (c?.status === "completed") return { ok: true, message: `Done. ${c.max_id} is complete: booked and fully paid.` };
    }
    return { ok: true, message: "Done" };
  } catch (e) {
    return fail(e);
  }
}
