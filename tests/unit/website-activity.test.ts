// Website activity receiver: signature, contract and receipt checks. Synthetic values only.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { parseActivityEvent, receiveWebsiteActivity, tripLine, validActivityReceipt } from "../../src/lib/website-activity.ts";

const secret = "s".repeat(40);
const keys = JSON.stringify({ "activity-1": secret });
function event(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1, environment: "test", eventId: randomUUID(), kind: "chat", subjectId: randomUUID(), revision: 1,
    occurredAt: "2026-11-30T10:00:00.000Z", visitor: { id: "v_" + "a".repeat(24), signedIn: false },
    contact: null, data: { messages: [{ role: "customer", text: "Goa in December?", at: "2026-11-30T10:00:00.000Z" }, { role: "assistant", text: "Sure.", at: "2026-11-30T10:00:01.000Z" }] },
    ...overrides,
  };
}
function signed(body: Record<string, unknown>, options: { secret?: string; timestamp?: number; eventId?: string } = {}) {
  const raw = JSON.stringify(body), timestamp = String(options.timestamp ?? Math.floor(Date.now() / 1000)), id = options.eventId ?? String(body.eventId);
  return new Request("https://crm.example.test/api/integrations/maxtravel/activity", {
    method: "POST", body: raw, headers: {
      "content-type": "application/json", "x-maxtravel-key-id": "activity-1", "x-maxtravel-timestamp": timestamp, "x-maxtravel-event-id": id,
      "x-maxtravel-signature": createHmac("sha256", options.secret ?? secret).update(`${timestamp}.${id}.${raw}`).digest("hex"),
    },
  });
}
const receipt = (e: { eventId: string; environment: string }) => ({ accepted: true, receiver: "safar", eventId: e.eventId, recordId: randomUUID(), environment: e.environment });

test("a correctly signed event is stored once and acknowledged with a matching receipt", async () => {
  const e = event(); let calls = 0;
  const response = await receiveWebsiteActivity(signed(e), { signingKeys: keys, ingest: async (parsed, hash) => { calls++; assert.equal(parsed.eventId, e.eventId); assert.match(hash, /^[0-9a-f]{64}$/); return { data: receipt(e), error: null }; } });
  assert.equal(response.status, 200);
  assert.equal(calls, 1);
  assert.ok(validActivityReceipt(await response.json(), e.eventId, "test"));
});

test("bad signatures, stale timestamps and missing keys never reach the database", async () => {
  const never = async () => { throw new Error("database must not be called"); };
  assert.equal((await receiveWebsiteActivity(signed(event(), { secret: "x".repeat(40) }), { signingKeys: keys, ingest: never })).status, 401);
  assert.equal((await receiveWebsiteActivity(signed(event(), { timestamp: Math.floor(Date.now() / 1000) - 3600 }), { signingKeys: keys, ingest: never })).status, 401);
  assert.equal((await receiveWebsiteActivity(signed(event(), { eventId: "not-a-uuid" }), { signingKeys: keys, ingest: never })).status, 401);
  assert.equal((await receiveWebsiteActivity(signed(event()), { signingKeys: undefined, ingest: never })).status, 503);
});

test("the contract rejects unknown kinds, bad contacts and oversized chat lines", () => {
  assert.throws(() => parseActivityEvent(event({ kind: "payment_card" })));
  assert.throws(() => parseActivityEvent(event({ contact: { email: "not-an-email", emailVerified: false, phoneVerified: false } })));
  assert.throws(() => parseActivityEvent(event({ contact: { phone: "98765", emailVerified: false, phoneVerified: false } })));
  assert.throws(() => parseActivityEvent(event({ data: { messages: [{ role: "customer", text: "x".repeat(4001), at: "2026-11-30T10:00:00.000Z" }] } })));
  assert.throws(() => parseActivityEvent({ ...event(), extra: true }));
  assert.equal(parseActivityEvent(event({ contact: { name: "Synthetic Guest", phone: "+919876543210", emailVerified: false, phoneVerified: true } })).contact?.phone, "+919876543210");
});

test("a replayed event with a different body is reported as a conflict", async () => {
  const e = event();
  const response = await receiveWebsiteActivity(signed(e), { signingKeys: keys, ingest: async () => ({ data: null, error: { code: "23505" } }) });
  assert.equal(response.status, 409);
});

test("trip lines read plainly for flights and hotels", () => {
  assert.equal(tripLine({ product: "FLIGHT", from: "HYD", to: "GOI", date: "2026-12-05", returnDate: "2026-12-09" }), "HYD to GOI, 2026-12-05 / return 2026-12-09");
  assert.equal(tripLine({ product: "HOTEL", hotelName: "Synthetic Stay", checkIn: "2026-12-05", checkOut: "2026-12-08" }), "Synthetic Stay, 2026-12-05 to 2026-12-08");
});
