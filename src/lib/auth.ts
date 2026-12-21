import "server-only";
import { friendlyError } from "./friendly";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

export type Me = {
  id: string;
  role: "boss" | "staff" | "client";
  full_name: string;
  email: string | null;
  can_see_profit: boolean;
  can_see_all_cases: boolean;
  customer_id: string | null;
  must_change_password: boolean;
  mfa_pending: boolean;
};

export const getMe = cache(async (): Promise<Me | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  const { data: p } = await supabase
    .from("profiles")
    .select("id, role, full_name, email, can_see_profit, can_see_all_cases, customer_id, must_change_password, active")
    .eq("id", data.user.id)
    .maybeSingle();
  if (!p || !p.active) return null;
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const mfa_pending = !!aal && aal.nextLevel === "aal2" && aal.currentLevel !== "aal2";
  return { ...p, can_see_profit: p.role === "boss", can_see_all_cases: p.role !== "client", mfa_pending } as Me;
});

export async function requireTeam() {
  const me = await getMe();
  if (!me) redirect("/login?e=inactive");
  if (me.mfa_pending) redirect("/login?mfa=1");
  if (me.must_change_password) redirect("/set-password");
  if (me.role === "client") redirect("/portal");
  return me;
}

export async function requireBoss() {
  const me = await requireTeam();
  if (me.role !== "boss") redirect("/dashboard");
  return me;
}

export async function requireClient() {
  const me = await getMe();
  if (!me) redirect("/login?e=inactive");
  if (me.mfa_pending) redirect("/login?mfa=1");
  if (me.must_change_password) redirect("/set-password");
  if (me.role !== "client") redirect("/dashboard");
  return me;
}

export type ActionResult<T = unknown> = { ok: true; data?: T; message?: string } | { ok: false; error: string };

export function fail(e: unknown): ActionResult<never> {
  return { ok: false, error: friendlyError(e) };
}
