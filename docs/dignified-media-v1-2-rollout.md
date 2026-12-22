# Dignified Media 1.2 client experience

## This pull request adds

- A package-driven booking request screen. Price and duration are read from active studio packages and booking totals are written server-side by an RPC; requests remain pending until staff confirmation. Confirmed bookings can initiate and verify their deposit through Paystack on the server.
- Client shoot journey status and a saved pre-shoot checklist with styling notes.
- Private gallery preview loading through the existing gallery-access Edge Function, customer favourites and print selections. Clients can also redeem Dignified Coins for eligible original-photo downloads through the existing secure coin-redownload function.
- Expiring guest gallery deep links. Tokens are generated with cryptographic randomness, SHA-256 hashed at rest, revocable, and return only short-lived preview URLs. The public guest-read action does not require a session JWT at the gateway; create/revoke actions validate the user's JWT inside the function.
- Persistent customer support messages, FAQ prompts and a human handoff request. This is not a model-backed AI chatbot.
- Dignified Coins wallet and history, coin-powered original-photo downloads, archive retrieval, quoted archive checkout and active storage-plan checkout using server-side payment verification.
- Cover-template previews and print order requests with prices calculated by a database function from staff-managed active products.
- A staff operations route for booking status, archive quotes, print orders and print catalogue management.
- An additive Supabase migration and a rollout checklist.

- Manager-configurable weekly studio hours and capacity drive live customer slot lookup; booking submission and approved rescheduling revalidate hours, blackout windows and capacity on the server. No opening hours are assumed until managers configure them.
- Successful Paystack booking deposits appear as an in-app receipt with amount, provider reference and verification time.
- Customer-requested booking cancellations and reschedules are recorded as pending change requests; the original booking remains unchanged until an authorised studio manager approves. Approval updates the booking in one database transaction.
- Delivered-gallery clients can submit per-photo correction requests (retouch, crop, colour, object removal or other) with instructions. The database verifies gallery/photo ownership, and the staff operations workspace provides a status queue.
- Studio owners/managers can assign a booking to a studio photographer through a role-checked RPC; assignment records who made the change and when.
- Print orders now support fulfilment notes, delivery tracking references and a delivered timestamp. Staff can update fulfilment details and clients can track progress from their account profile.
- Owner/manager staff can create booking-linked QR guest-upload pages with hashed access tokens, upload deadlines and atomic image quotas. Guests can submit up to 10 images per form (15 MB each); uploads use short-lived signed upload tokens into a private bucket.
- Guest submissions are recorded with consent and held in a private moderation queue. Owners, managers and editors can approve them for editing or reject them; approval does not publish images or attach them to delivered client galleries.
- Original-photo downloads remain gated through the existing coin-redownload Edge Function; guest sharing continues to expose preview images only, using short-lived signed URLs.

## Deployment and verification gates

1. Apply migrations 20261217080000_dignified_experience.sql, 20261222100000_booking_change_requests.sql, 20261222110000_studio_availability.sql and 20261222120000_gallery_correction_requests.sql and 20261222130000_photographer_assignment_print_fulfilment.sql and 20261222140000_qr_event_guest_uploads.sql to staging only, then validate SQL and RLS with customer and staff test accounts.
2. Deploy the gallery-sharing and event-gallery Edge Functions with the existing Supabase server secrets.
3. Verify the studio-galleries bucket exists and preview_path files have been uploaded.
4. Configure print products and real prices. New products are inactive by default.
5. Configure actual active storage plan prices and terms before customers can purchase a plan.
6. Verify Paystack booking-deposit, archive-retrieval and storage-plan initialization and transaction verification on staging.
7. Run the Dignified Media TypeScript check, Android bundle/APK workflow and admin build; test booking availability configuration and capacity limits, deposit payment receipt, cancellation/reschedule approval and rejection, client photo-correction submission, staff correction status updates, manager-only photographer assignment, print tracking and delivered status, QR event creation, token expiry, upload quota under concurrent requests, invalid image-format/oversized-file rejection, private guest upload, moderation permissions, gallery, guest link, archive, storage, print request and staff roles.

## Not activated by this pull request

- Push notification delivery, device tokens and quiet-hour enforcement.
- Model-backed AI chat responses.
- Print checkout/payment capture and shipping integrations. Print orders are requests for staff review.
- Storage automatic renewal and retention enforcement. No storage plans are activated or priced by this change.
- A universal public read-only guest-gallery website. QR event links support secure guest photo submissions on the web, but they do not expose delivered gallery previews or original photographs.
- Uploaded/downloadable cover artwork; template cards are previews until actual creative assets are uploaded.
- Real-time studio slot reservation and photographer assignment. A booking request requires staff confirmation.

No migration or Edge Function is deployed to production by this PR.


## Referrals, vouchers and membership tiers

- Apply `20261222150000_referrals_vouchers_membership_tiers.sql` to staging only.
- Referral codes are created per customer and may be claimed only before the referred customer makes their first studio booking. Both users receive the configured Dignified Coins only when that referred customer's first studio booking transitions to Ready; the trigger is idempotent.
- Membership tier progress is based on Ready studio bookings. Active tier coin bonuses are included in the server-side session reward calculation; historical rewards are not recalculated.
- Voucher codes are manager-created with a fixed NGN amount or a percentage discount and a maximum redemption count/optional expiry. A customer may reserve one voucher for 12 hours; it is applied to the next booking request and consumed atomically with the booking. The database adjusts the deposit proportionally to the discounted booking total.
- Test self-referral rejection, second-referral rejection, existing-customer rejection, first completed booking reward, duplicate-trigger protection, zero-value reward settings, inactive/expired/fully redeemed vouchers, simultaneous voucher reservations, booking rollback, package minimums, fixed and percentage discounts, and correct tier bonus thresholds.
- Tier and referral reward settings may be adjusted by Studio owners/managers. Voucher creation and activation are owner/manager-only. Client inserts or updates to referral, voucher redemption and coin ledger records are not granted.


## Customer retention and storage lifecycle

- Apply `20261222160000_customer_retention_storage_lifecycle.sql` to staging only. It adds customer-scoped notification preferences, a private in-app notification inbox, and customer-owned occasion reminder records.
- The Dignified Media Settings screen now exposes booking/gallery/storage/occasion reminder preferences, a notification inbox view, and add/list occasion reminder actions. Occasion reminders are opt-in and default off.
- Deploy `customer-retention-worker` to staging and set the server-only `RETENTION_CRON_SECRET`. The function has JWT verification disabled because it authenticates the scheduler using that dedicated secret; never expose the secret in a client app. Invoke from a trusted hourly scheduler.
- The worker queues deduplicated confirmed-booking reminders, storage renewal reminders at 7/3/1 days, occasion reminders, and storage grace/expiry notices. Customers can read only their own notifications; only the trusted worker inserts them, and read receipts use an owner-scoped RPC.
- Storage subscriptions move from active to a seven-day grace period and then expired. Expiry does not delete gallery/photo objects or private archives. Renewal continues through the existing customer-initiated Paystack checkout; automatic card debits are not implemented or enabled.
- Staging checks: reject missing/wrong scheduler secrets; verify RLS between two customers; confirm occasion reminders require opt-in; rerun worker to verify deduplication; test 24-hour booking window, 7/3/1-day storage reminders, grace/expiry transitions, manual renewal, and confirm no media deletion.


## Booking add-ons and staff calendar

- Apply `20261222170000_booking_add_ons_staff_calendar.sql` to staging only.
- Owners/managers can create optional booking extras with a client-facing description, NGN price, deposit contribution and additional appointment minutes. New extras are inactive until explicitly activated.
- Customer booking requests can include up to 10 active add-ons. The database validates active IDs, prices, deposits, duration, studio capacity, opening hours and blackout windows. Add-on prices and durations are snapshotted against the booking; later catalogue edits do not change existing bookings.
- Vouchers are applied to the combined package + add-on value. The deposit is prorated from the combined package/add-on deposit contribution after discount. Booking end time includes add-on duration, so availability and closing-time validation account for the selected extras.
- The staff workspace now includes an agenda calendar with date-range and photographer filters, plus a manager-controlled add-on catalogue.
- Photographer assignments are protected by a database exclusion constraint against overlapping studio bookings. Assignment RPC serializes work for the selected photographer and returns a clear conflict error. The migration intentionally stops if pre-existing overlapping assignments are found so staff can resolve them before activation.

### Staging verification

1. Resolve any existing overlapping assigned-photographer bookings before applying the migration; verify the exclusion constraint blocks a conflicting assignment, direct status/time overlap and an approved reschedule.
2. Verify photographer assignment is restricted to owners/managers, and selected users have a studio photographer/owner/manager membership.
3. Create an inactive add-on, activate it, change its price, and confirm the customer catalogue exposes active items only to ordinary customers.
4. Confirm deposits cannot exceed prices, extra time is bounded, duplicate add-on IDs and more than 10 add-ons are rejected, and inactive/unknown IDs are rejected server-side.
5. Request a booking with no extras, one extra and multiple extras; verify total, deposit, end time, booking add-on snapshots and the customer/staff views.
6. Test voucher minimum spend and fixed/percentage discount calculations over package + extras, including proportional deposit calculation and rollback if booking creation fails.
7. Confirm availability RPC and booking request use the add-on duration consistently with slot capacity, opening hours and blackout periods.
8. Edit/deactivate an add-on after a booking exists and confirm the historic booking snapshot and total remain unchanged.
9. Verify staff calendar filtering by date range, photographer and unassigned bookings, including WAT display and sessions spanning the selected date boundaries.

No staging or production database changes have been executed by this commit. The migration must be validated in staging first.


## Native push notifications and AI-assisted support

- Apply `20261222180000_push_delivery_ai_support.sql` to staging only. It adds private device tokens, controlled registration RPCs, an atomic push queue, assistant message metadata and daily AI support quotas. It also adds inbox notification triggers for booking status, gallery delivery, successful payment and human staff replies.
- The Dignified Media app includes opt-in Expo push registration, foreground notification handling, notification tap routing and category preference controls. Customers who deny permission or disable push retain their private in-app inbox.
- The scheduled `customer-retention-worker` now sends due inbox items via Expo Push, tracks attempts/tickets, retries transient failures up to five attempts and disables invalid device tokens. Push delivery honours master opt-in and category preferences. Expo tickets indicate acceptance, not guaranteed device display.
- Configure `EXPO_PUBLIC_EAS_PROJECT_ID` in the EAS build environment and Android FCM v1 credentials in EAS. Configure `EXPO_ACCESS_TOKEN` as a server-side secret only if the Expo project requires it. Push is not live until this configuration and physical-device staging checks pass.
- The `studio-support-assistant` Edge Function verifies JWT and ownership of the customer conversation/message, uses server-side `OPENAI_API_KEY` and `OPENAI_CHAT_MODEL`, limits customers to 12 AI requests per Lagos day and stores idempotently linked assistant replies. It only sees recent chat messages and cannot access private booking/gallery/payment data.
- Missing AI credentials, provider failures or quota limits automatically raise human handoff while preserving the customer message. The admin Operations workspace includes a customer support inbox where staff can reply and resolve handoffs. Customers are told when an automated assistant is active and not to share passwords, verification codes or card data.
- Set OpenAI secrets only in Supabase Edge Function secret configuration. Deploy `studio-support-assistant` with JWT verification enabled. Deploy the updated `customer-retention-worker` using `RETENTION_CRON_SECRET` and a trusted hourly scheduler.
- Detailed EAS/FCM/OpenAI configuration and staging test plan: `docs/dignified-media-push-ai-support.md`.
- Supabase staging auth is currently unavailable. No migration or Edge Function from this batch has been deployed to production or validated against staging.
