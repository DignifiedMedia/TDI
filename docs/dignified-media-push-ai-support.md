# Native push notifications and AI-assisted support

This batch adds code paths for native customer push notifications and AI-assisted studio support. It does not enable production delivery by itself.

## Native push notifications

- The Dignified Media client uses Expo Notifications and Expo Device. Push is opt-in and defaults off. The app asks the OS for permission only after a customer enables the setting.
- Android uses a dedicated Dignified Media notification channel. The EAS project ID is read from `EXPO_PUBLIC_EAS_PROJECT_ID` (or the existing EAS Expo config). If the project ID is absent, the app explains that push setup is incomplete and does not register a token.
- Customer Expo tokens are registered/unregistered through auth-checked Supabase RPCs. The device token table has no direct customer read/write grants; only the trusted delivery worker can query it. If OS notification permission is revoked, the client unregisters its stale token and clears the server-side push opt-in.
- The existing scheduled `customer-retention-worker` now claims due push items through an atomic queue RPC and sends Expo Push messages in batches. It tracks attempts/tickets, retries transient errors up to five times and disables tokens that Expo reports as unregistered.
- Push respects the customer's master push opt-in and notification-category preferences. Customers who deny permission, turn push off, or have no registered device continue to receive items in the private in-app inbox.
- Booking status changes (confirmed, ready, cancelled), gallery delivery, human staff chat replies, booking deposits, archive-retrieval checkout and storage-plan checkout create deduplicated inbox notifications. Existing booking, storage and occasion reminders are also eligible for push according to their category preferences.
- The root app handles foreground alerts and routes notification taps back into the client experience.

### Required environment and credentials

1. Set `EXPO_PUBLIC_EAS_PROJECT_ID` in the Dignified Media EAS build environment. This is a public project identifier, not a secret.
2. Configure Android FCM v1 credentials for the EAS project. iOS push also requires APNs credentials if/when iOS distribution is enabled.
3. If Expo Push security is enabled for this project, set `EXPO_ACCESS_TOKEN` as a server-side secret for the scheduled Edge Function. It is never stored in the mobile app.
4. Deploy the migration and `customer-retention-worker` to staging; set `RETENTION_CRON_SECRET` and invoke the worker from the trusted hourly scheduler. Do not expose the cron secret to clients.

Expo Push tickets indicate that Expo accepted a message; they are not proof that the device displayed it. Device delivery receipts and real-device validation remain part of staging acceptance.

## AI-assisted support and staff handoff

- The existing customer support chat continues to persist messages in the studio conversation. Customer messages now carry an explicit `sender_kind=customer`.
- The `studio-support-assistant` Edge Function requires a valid Supabase JWT and checks that the caller owns the specified Dignified Media studio conversation and customer message.
- The assistant receives only recent support chat messages; it has no query path to booking, payment, gallery, storage or other private customer records. The system prompt prohibits invented prices, availability, refund promises and other account-specific claims.
- The model is selected via server-side `OPENAI_CHAT_MODEL`; credentials are supplied using server-side `OPENAI_API_KEY`. Neither secret is shipped in the app.
- The function limits usage to 12 assistant requests per customer per Lagos calendar day. It avoids duplicate persisted replies by uniquely linking an assistant message to its source customer message. It also rechecks the human-handoff flag immediately before saving an automated reply.
- If OpenAI credentials are missing, the provider is unavailable, or the daily quota is reached, the customer message is preserved and automatically handed to the studio team. It is not silently discarded.
- The customer UI labels assistant responses separately from staff responses and tells customers not to share passwords, verification codes or card details. It explains that the assistant cannot inspect private account records.
- Staff can open the Customer Support Inbox in the Studio Operations workspace, read the conversation, reply as the studio team and mark a human handoff resolved. New human staff replies create inbox notifications.

### Required AI setup

- Set `OPENAI_API_KEY` and `OPENAI_CHAT_MODEL` only as Supabase Edge Function secrets in staging/production. Never add them to Expo config, source control, mobile app environment variables or admin browser code.
- Deploy `studio-support-assistant` to staging with JWT verification enabled.
- Confirm the configured model is available to the API key and matches the Chat Completions interface used by this function.

## Database and deployment

- Apply `20261222180000_push_delivery_ai_support.sql` to staging only.
- Deploy `studio-support-assistant` to staging with JWT verification enabled.
- Deploy the updated `customer-retention-worker` to staging with `RETENTION_CRON_SECRET` and any optional `EXPO_ACCESS_TOKEN`.
- No production migration, worker or AI function deployment is included in this PR. Supabase staging validation is currently blocked by the linked PostgreSQL authentication error; do not treat these migrations as applied.

## Staging test checklist

1. Customer A cannot read or register Customer B's push token; direct table access is denied; register/unregister RPCs work only for the authenticated owner.
2. Check opt-in false by default, OS permission denied, OS permission allowed, logout token removal, app restart token re-registration and customer push-off behaviour.
3. Validate Android FCM credentials on a physical device and ensure push is not claimed as delivered from simulator-only tests.
4. Validate push category settings independently for booking, payment, message, gallery, storage, occasion and marketing notification types.
5. Verify new booking status, delivered gallery, booking deposit, archive checkout, storage-plan checkout and staff-reply events create one inbox item each; verify unique keys prevent duplicates.
6. Run the scheduled worker twice; check atomic queue claims, successful Expo ticket handling, invalid device token disablement, transient retry and five-attempt limit. Confirm private in-app notifications remain available when push is suppressed.
7. Verify notification tap returns to the app, and foreground notifications display on Android.
8. Call the AI function without JWT, with a different customer's conversation ID, with a non-customer message ID and with a staff-handoff conversation; all must be rejected or return handoff without generating an answer.
9. With OpenAI secrets absent, confirm the user message is saved and human handoff is raised; with valid staging secrets, verify an assistant reply is saved as `sender_kind=assistant` and linked to the source message.
10. Verify the daily quota rejects request 13, duplicate calls do not create duplicate assistant replies and a handoff raised during the model call prevents the assistant reply from being saved.
11. Confirm customer UI labels AI vs staff clearly, staff inbox can reply and resolve handoffs, and staff replies create push-eligible inbox items.
12. Confirm no credentials, private photos, booking details, payment records or raw device tokens are returned to the client or exposed in logs.

