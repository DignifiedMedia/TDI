# Dignified Media + The Dignified Institute

Android-first monorepo for three products:
- **Dignified Media** — studio customer app for shoots, event photography, galleries, corrections, archive, chat and rewards.
- **TDI** — separate student app. Student workflows remain a discovery phase; do not mix course assumptions into the studio customer app.
- **Admin** — one role-secured staff workspace for both brands.

## Product delivery order
1. Dignified Media customer journey: auth, packages, booking requests, verified payments, booking status, private gallery, correction requests, chat and profile.
2. Unified staff operations: booking calendar, availability, assignments, payments, gallery delivery, correction handling, archive, customer support and reports.
3. TDI student discovery and implementation: define learner personas, course delivery, enrollment, learning progress and certificates with the owner before expanding student screens.

## Architecture and environments
- One GitHub monorepo with three apps, shared theme/auth utilities and versioned Supabase migrations.
- One Supabase project per environment, shared by all three apps in that environment; isolate brands with brand, staff roles and Row Level Security.
- Apply and verify migrations in a dedicated staging Supabase project first. Production data is never a test fixture.
- Never put Supabase service-role keys, Paystack secret keys or other server secrets in mobile apps or Git.
- Keep all work on a test branch and use pull requests. Production merges/releases require explicit owner approval.

## Payments
- Paystack for studio bookings and event photography. Initialize and verify transactions on trusted server functions; never trust a client success callback.
- Google Play Billing for digital storage subscriptions sold in the Android app, subject to current Play policy. Validate purchase tokens on a trusted backend and process subscription lifecycle notifications.
- No cash-out or transfer for Dignified Coins. Coin balances are derived from an auditable transaction ledger.

## Dignified Media customer app
Bottom navigation: Home, Gallery, Chat and Profile, with a prominent gold floating Book action.
- Booking catalog for shoots, events and other studio services; prices, deposits and durations are managed by staff.
- Payment choices exposed by configured Paystack checkout; provider availability determines supported methods (card, bank transfer and OPay).
- Private delivered galleries with expiring, revocable web shares and optional password protection.
- Downloadable wedding, birthday and newborn cover templates for social statuses.
- One correction round per booking, with a defined deadline, scope and staff review.
- Paid archive retrieval when source files remain available; storage subscription with retention limits and billing disclosures.
- AI first-line support with clear human handoff and staff inbox.
- Dignified Coins earned after eligible completed sessions and spent on eligible re-downloads; no cash value.
- Later phases: session progress, photo selection, print shop, vouchers, referrals, reviews and anniversary reminders.

## Security and operations
- Private photo buckets; short-lived signed URLs; never expose storage paths as public links.
- Server-side booking price/deposit calculation and availability collision checks.
- Payment records change to successful only after server-side provider verification.
- RLS on every customer table; staff access is scoped by brand and role.
- Audit important staff actions, payment events, coin ledger entries and archive retrievals.
- Backups, retention policy, deletion/export process, rate limits and monitoring before production.

## Brand tokens
Navy #17243D, gold #C6A15B, white #FFFFFF, ash #E9EAED, black #171717. These are the working palette; final brand approval can refine the exact values.

## Build and release
- Expo/EAS builds Android APKs for private distribution and Android App Bundles for store distribution.
- OTA updates are only for compatible JS/assets; native changes require a new signed APK/AAB.
- Do not call an app production-ready until CI, real-device auth, booking, payment verification, gallery access, permissions and release signing have been tested.
