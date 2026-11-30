# Website activity from maxtravel.in

The **Website** page (`/website`) shows, per person:

- Max AI chats: the customer's questions and Max AI's answers.
- Enquiries saved through Max AI or the website (visa, insurance, holiday, cruise, bus, partnership).
- Customers who reviewed a fare or room and left without paying (signed-in customers only).
- Payments that were started but not completed.
- Bookings, with status, cancellations and refunds.

A person's activity is grouped by browser/account. Activity with the same email or phone is merged into one timeline. If the phone or email matches an existing Safar customer, the visitor shows a link to that customer.

Staff can set a follow-up status (New, Following up, Done), assign it to someone, and add a note. New activity on a visitor marked Done reopens it as New. Booking and reviewed amounts are shown only to the owner, matching the finance rules elsewhere in Safar.

## What it changes

- Migration `20261130000001_website_activity.sql` adds new tables (`website_visitors`, `website_activity`, `private.website_activity_events`) and functions. It does not alter, insert, update or delete anything in existing tables (customers, cases, bookings, invoices, payments, profiles), adds no triggers to them and no foreign keys to them, so it takes no locks on them. Existing customers are only read, to show a "same phone or email as" link.
- Every write the feature makes goes to its own three tables, through `receive_website_activity` (signed receiver only) and `update_website_visitor` (follow-up status/note). Removing the feature means dropping those tables and functions; nothing else needs undoing.
- New receiver: `POST /api/integrations/maxtravel/activity`, authenticated by an HMAC signature, not by a staff login. It is off until `SAFAR_WEBSITE_ACTIVITY_SIGNING_KEYS` is set.
- A **Website** item in the navigation.

## Rollout: staging first

Safar's live database is in daily use. Earlier guidance (17 November 2026) still applies: do not apply this migration to live without a tested staging run and the owner's approval for a maintenance window.

1. Create or reuse a separate staging Safar (its own database, domain and secrets, synthetic data only).
2. Apply the migration there and deploy this branch.
3. Generate a new random secret (at least 32 characters). On staging Safar set:
   `SAFAR_WEBSITE_ACTIVITY_SIGNING_KEYS={"activity-1":"THE_SECRET"}`
4. On a booking-site staging or test deployment set:
   `SAFAR_ACTIVITY_URL=https://STAGING_SAFAR_DOMAIN/api/integrations/maxtravel/activity`, `SAFAR_ACTIVITY_KEY_ID=activity-1`, `SAFAR_ACTIVITY_SIGNING_KEY=THE_SECRET`, `SAFAR_ACTIVITY_MODE=test`
   and start the booking site's `activity-worker` (Compose profile `activity`).
5. Chat with Max AI, save an enquiry, review a fare while signed in and leave, and complete a test booking. Check that each appears under **Website → Test website** within a few minutes.
6. For live: back up, apply the migration in an agreed window, set a different live secret on both sides and `SAFAR_ACTIVITY_MODE=live`.

## Switching it off

Stop the booking site's `activity-worker`, or clear `SAFAR_WEBSITE_ACTIVITY_SIGNING_KEYS` here (the receiver then answers 503 and the sender retries later). Nothing else in Safar depends on these tables.

## Tests

- `npm run test:unit`: receiver signature and contract checks (`tests/unit/website-activity.test.ts`).
- `npm run test:db`: `supabase/tests/database/website_activity.test.sql` (needs the local Supabase stack).
