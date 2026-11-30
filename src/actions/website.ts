"use server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { fail, getMe, type ActionResult } from "@/lib/auth";

/** Staff follow-up on a website visitor: status, assignee and a note. */
export async function updateWebsiteVisitor(input: { id: string; version: number; status: string; assignedTo: string | null; note: string }): Promise<ActionResult<{ version: number }>> {
  try {
    const me = await getMe();
    if (!me || me.role === "client") return { ok: false, error: "Not allowed." };
    if (!["NEW", "FOLLOWING_UP", "DONE"].includes(input.status) || input.note.length > 2000) return { ok: false, error: "Check the status and note." };
    const sb = await createClient();
    const { data, error } = await sb.rpc("update_website_visitor", { p_id: input.id, p_version: input.version, p_status: input.status, p_assigned: input.assignedTo || null, p_note: input.note });
    if (error) return { ok: false, error: error.code === "40001" ? "Someone else updated this visitor. Reload to see the latest." : "Could not save." };
    revalidatePath(`/website/${input.id}`);
    return { ok: true, data: { version: (data as { version: number }).version }, message: "Saved." };
  } catch (e) { return fail(e); }
}
