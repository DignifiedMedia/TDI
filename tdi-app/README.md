# Dignified Media Customer App

Android-first customer photography app maintained in the TDI repository.

## Customer features

- Google sign-in and email/password sign-up, sign-in and password reset.
- Customer home, studio package catalogue and booking requests.
- Gallery, studio chat, profile and customer services navigation.
- **Dignified Coins:** the initial configurable reward is 100 coins when a studio booking changes to `ready`; the initial re-download unlock cost is 10 coins per photo. A photo is charged once per customer, and coins cannot be withdrawn or cashed out.
- **Photo Archive:** customers request recovery, studio staff check availability and enter a quote, then the customer pays the quoted amount through Paystack. Staff still need to locate/recover the original files, attach the recovered private gallery and mark the request ready; the customer can then open it from the Gallery tab.
- **Cover Templates:** wedding, birthday and newborn designs. Customers choose a photo from their phone and save a portrait JPEG or share it using the native share sheet.
- **Storage subscriptions:** active plans are loaded from the database and purchased through Paystack. No plans are activated or priced by default; the studio must create real plans before customers can subscribe.

## Local setup

1. Install workspace dependencies from the repository root with pnpm.
2. Configure `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` using the TDI Supabase project's public URL and publishable/anon key.
3. Enable Google under Supabase Authentication providers and add the app callback URL to allowed redirect URLs.
4. Run `pnpm --dir tdi-app start`.

## Customer-services backend rollout

The migrations in `supabase/migrations` add the wallet/ledger, idempotent booking reward, photo unlocks, archive requests, storage plans/subscriptions, cover templates and staff policies.

The following Edge Functions are source-controlled:

- `gallery-access`: customer sessions receive preview URLs only; originals remain locked.
- `coin-redownload`: atomically redeems coins once per photo and returns a short-lived signed original download URL.
- `customer-purchases`: initializes and verifies Paystack payments for archive quotes and storage plans.

Before deploying, link the CLI to the **test Supabase project** and verify the linked project reference. The checked-in `supabase/config.toml` uses a non-production placeholder reference intentionally; do not replace it with the live TDI project until the test migration and function checks have passed and production rollout is approved.

Deploy the migrations in order, then deploy the three functions. Required Edge Function secrets are `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `PAYSTACK_SECRET_KEY`. Never expose a service-role or Paystack secret in the Android app.

The studio must configure reward and re-download rates in `studio_loyalty_settings`, create and activate `storage_plans` with real NGN prices, and manage archive quotes through the staff workflow. The initial coin defaults are product defaults and can be changed by an owner/manager.

**Important rollout boundary:** the production Supabase project has not been migrated and its currently deployed `gallery-access` function has not been replaced yet. Until the secure replacement is deployed, the old endpoint may still issue original-photo links. Do not treat coin-protected downloads as production-enforced before that deployment.

Storage subscriptions currently record paid plan entitlements and expiry dates. Automatic renewal and automatic enforcement of a gallery-retention extension still require the studio to define its baseline retention policy.

## Android builds and OTA updates

- OTA updates are configured to check automatically when the app starts (`ON_LOAD`) and download compatible JS/assets updates.
- The app uses `runtimeVersion.policy = appVersion`: publish OTA updates only to binaries with the matching app version/runtime.
- Create/link the EAS project once: run `eas login`, then `eas update:configure` from this directory. This writes the real EAS project ID and update URL into app configuration.
- Native modules, Android permissions, app config/native code, or SDK changes require a new Android build.
- EAS project linking and a first preview/production binary are still required before OTA delivery can work on installed devices.

Never put Supabase secret/service-role keys in the app. OAuth provider credentials and redirect allowlists must be configured in Supabase.
