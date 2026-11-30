import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/** Website activity from maxtravel.in (Max AI chats, enquiries, unfinished checkouts,
 * bookings). Signed with HMAC-SHA256 over `timestamp.eventId.body`. Authentication
 * precedes all database access; diagnostics never include payloads or keys. */

export const activityKinds = ["chat", "enquiry", "checkout_abandoned", "payment_incomplete", "booking"] as const;
export type ActivityKind = (typeof activityKinds)[number];
type Obj = Record<string, unknown>;
export type ActivityContact = { name?: string; email?: string; phone?: string; emailVerified: boolean; phoneVerified: boolean };
export type ActivityEvent = {
  schemaVersion: 1; environment: "test" | "live"; eventId: string; kind: ActivityKind; subjectId: string; revision: number;
  occurredAt: string; visitor: { id: string; signedIn: boolean }; contact: ActivityContact | null; data: Obj;
};
export type ActivityReceipt = { accepted: true; receiver: "safar"; eventId: string; recordId: string; environment: "test" | "live" };

export const MAX_ACTIVITY_BYTES = 160 * 1024;
const object = (value: unknown): value is Obj => typeof value === "object" && value !== null && !Array.isArray(value);
export const isUuid = (value: unknown): value is string => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const instant = (value: unknown) => typeof value === "string" && value.length <= 35 && /^\d{4}-\d{2}-\d{2}T[0-9:.]+Z$/.test(value) && Number.isFinite(Date.parse(value));
const short = (value: unknown, max: number) => value === undefined || (typeof value === "string" && value.length >= 1 && value.length <= max && !/[\u0000-\u001f\u007f]/.test(value));

/** Wire contract check. Kind-specific data stays a JSON object of bounded size. */
export function parseActivityEvent(value: unknown): ActivityEvent {
  const bad = (): never => { throw new Error("Invalid activity"); };
  if (!object(value)) return bad();
  const allowed = ["schemaVersion", "environment", "eventId", "kind", "subjectId", "revision", "occurredAt", "visitor", "contact", "data"];
  if (Object.keys(value).some((key) => !allowed.includes(key)) || !allowed.every((key) => Object.hasOwn(value, key))) return bad();
  const v = value;
  if (v.schemaVersion !== 1 || (v.environment !== "test" && v.environment !== "live") || !isUuid(v.eventId)
    || typeof v.kind !== "string" || !(activityKinds as readonly string[]).includes(v.kind)
    || typeof v.subjectId !== "string" || v.subjectId.length < 1 || v.subjectId.length > 200
    || typeof v.revision !== "number" || !Number.isInteger(v.revision) || v.revision < 1 || v.revision > 1_000_000
    || !instant(v.occurredAt) || !object(v.data)) return bad();
  if (!object(v.visitor) || typeof v.visitor.id !== "string" || !/^v_[0-9a-f]{24}$/.test(v.visitor.id) || typeof v.visitor.signedIn !== "boolean") return bad();
  if (v.contact !== null) {
    if (!object(v.contact)) return bad();
    const c = v.contact;
    if (Object.keys(c).some((key) => !["name", "email", "phone", "emailVerified", "phoneVerified"].includes(key))) return bad();
    if (typeof c.emailVerified !== "boolean" || typeof c.phoneVerified !== "boolean" || !short(c.name, 120) || !short(c.email, 254)) return bad();
    if (c.email !== undefined && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(c.email))) return bad();
    if (c.phone !== undefined && (typeof c.phone !== "string" || !/^\+[1-9]\d{7,14}$/.test(c.phone))) return bad();
  }
  if (v.kind === "chat") {
    const messages = v.data.messages;
    if (!Array.isArray(messages) || messages.length > 200 || !messages.every((line) => object(line)
      && (line.role === "customer" || line.role === "assistant") && typeof line.text === "string" && line.text.length <= 4000 && instant(line.at))) return bad();
  }
  return v as unknown as ActivityEvent;
}

export function validActivityReceipt(value: unknown, eventId: string, environment: "test" | "live"): value is ActivityReceipt {
  return object(value) && value.accepted === true && value.receiver === "safar" && value.eventId === eventId
    && value.environment === environment && isUuid(value.recordId);
}

const json = (value: unknown, status = 200) => Response.json(value, { status, headers: { "Cache-Control": "private, no-store" } });
export async function boundedBody(request: Request, max = MAX_ACTIVITY_BYTES) {
  if (Number(request.headers.get("content-length") ?? 0) > max) throw new Error("body_size");
  const reader = request.body?.getReader(); if (!reader) throw new Error("body_missing");
  const chunks: Uint8Array[] = []; let size = 0;
  while (true) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > max) { await reader.cancel(); throw new Error("body_size"); } chunks.push(value); }
  return Buffer.concat(chunks).toString("utf8");
}

type Ingest = (event: ActivityEvent, hash: string) => Promise<{ data: unknown; error: { code?: string } | null }>;
export async function receiveWebsiteActivity(request: Request, options: { signingKeys: string | undefined; ingest: Ingest; now?: number }) {
  let keyMap: Obj;
  try { const parsed = JSON.parse(options.signingKeys ?? ""); if (!object(parsed) || Object.keys(parsed).length > 10) throw Error(); keyMap = parsed; }
  catch { return json({ error: "Website activity integration is unavailable." }, 503); }
  const keyId = request.headers.get("x-maxtravel-key-id") ?? "", timestamp = request.headers.get("x-maxtravel-timestamp") ?? "";
  const eventId = request.headers.get("x-maxtravel-event-id") ?? "", signature = request.headers.get("x-maxtravel-signature") ?? "";
  const secret = Object.hasOwn(keyMap, keyId) ? keyMap[keyId] : null;
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(keyId) || typeof secret !== "string" || secret.length < 32 || secret.length > 4096 || !/^\d{10}$/.test(timestamp)
    || Math.abs((options.now ?? Date.now()) / 1000 - Number(timestamp)) > 300 || !isUuid(eventId) || !/^[0-9a-f]{64}$/i.test(signature)) {
    return json({ error: "Invalid integration signature." }, 401);
  }
  let raw: string;
  try { raw = await boundedBody(request); } catch { return json({ error: "Invalid activity body." }, 413); }
  const expected = createHmac("sha256", secret).update(`${timestamp}.${eventId}.${raw}`).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, "hex"))) return json({ error: "Invalid integration signature." }, 401);
  let event: ActivityEvent;
  try { event = parseActivityEvent(JSON.parse(raw)); if (event.eventId !== eventId) throw Error(); } catch { return json({ error: "Check the activity details." }, 400); }
  try {
    const { data, error } = await options.ingest(event, createHash("sha256").update(raw).digest("hex"));
    if (error) {
      const conflict = ["23505", "40001"].includes(error.code ?? "");
      return json({ error: conflict ? "This event conflicts with an earlier delivery." : "Activity could not be recorded." }, conflict ? 409 : 503);
    }
    if (!validActivityReceipt(data, event.eventId, event.environment)) return json({ error: "Activity receipt unavailable." }, 503);
    return json(data);
  } catch { return json({ error: "Activity could not be recorded." }, 503); }
}

/** Plain-language one-liners for lists and timelines. */
export function tripLine(trip: unknown): string {
  if (!object(trip)) return "Trip details not supplied";
  if (trip.product === "HOTEL") return [trip.hotelName ?? trip.city ?? "Hotel stay", trip.checkIn && trip.checkOut ? `${trip.checkIn} to ${trip.checkOut}` : null].filter(Boolean).join(", ");
  const legs = Array.isArray(trip.legs) ? trip.legs.filter(object) : [];
  const route = legs.length ? legs.map((leg) => `${leg.from}-${leg.to}`).join(", ") : `${trip.from ?? "?"} to ${trip.to ?? "?"}`;
  return [route, trip.date ? String(trip.date) + (trip.returnDate ? ` / return ${trip.returnDate}` : "") : null].filter(Boolean).join(", ");
}
export const kindLabels: Record<ActivityKind, string> = {
  chat: "Max AI chat", enquiry: "Enquiry", checkout_abandoned: "Left at price review", payment_incomplete: "Payment not completed", booking: "Booking",
};
