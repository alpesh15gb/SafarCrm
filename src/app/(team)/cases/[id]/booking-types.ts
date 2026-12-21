import type { Service } from "@/lib/constants";

export type Line = {
  id: string; case_id: string; service: Service; status: string; reference: string | null; traveller_ids: string[];
  supplier_id: string | null; supplier: { id: string; name: string } | null;
  supplier_cost: number; selling_price: number; commission_type: "amount" | "percent"; commission_value: number; commission_amount: number;
  gst: number; payment_due_date: string | null; supplier_due_date: string | null; notes: string | null; details: Record<string, unknown>;
  visible_to_client: boolean; service_date: string | null; summary: string | null; cancel_reason: string | null;
  cancellation_charge: number; refund_to_client: number; refund_from_supplier: number; cancelled_at: string | null;
  money?: { billed: number; sale: number; cost: number; profit: number | null; margin: number | null };
};

export type Lookups = Record<string, { value: string; extra: Record<string, string> }[]>;
export type Cust = { full_name: string; mobile: string; whatsapp: string | null; email: string | null };

export type Trip = { start: string | null; end: string | null };
/** What we know about airports and airlines, for IATA checks. */
export type Iata = { airports: Set<string>; indian: Set<string>; airlineByCode: Map<string, string>; tzByCode: Map<string, string> };
export function iataFrom(lookups: Lookups): Iata {
  return {
    airports: new Set((lookups.airport ?? []).map((a) => a.value)),
    indian: new Set((lookups.airport ?? []).filter((a) => a.extra?.country === "IN").map((a) => a.value)),
    airlineByCode: new Map((lookups.airline ?? []).filter((a) => a.extra?.code).map((a) => [a.extra.code, a.value])),
    // only airports whose zone is recorded; an unknown zone stays unknown
    tzByCode: new Map((lookups.airport ?? []).filter((a) => a.extra?.tz).map((a) => [a.value, a.extra.tz])),
  };
}
export const isIntl = (d: Record<string, unknown>, iata: Iata) =>
  ((d.sectors as { from?: string; to?: string }[]) ?? []).some((x) => [x.from, x.to].some((c) => c && /^[A-Z]{3}$/.test(c) && !iata.indian.has(c)));
