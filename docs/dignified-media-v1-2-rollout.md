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
