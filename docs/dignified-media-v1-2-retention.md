# Customer retention and storage lifecycle

## Batch implementation
- Added a private customer notification inbox and preference records.
- Added customer-owned occasion reminders with explicit opt-in; occasion reminders default off.
- Added a trusted scheduled retention worker for confirmed-session reminders, storage renewal reminders (7/3/1 days), seven-day storage grace periods, and occasion reminders.
- Storage subscriptions transition from active to grace_period and then expired. No stored photo/gallery is deleted by this worker.
- Customers renew through the existing Paystack checkout flow. This batch does not initiate automatic card debits or claim that Paystack recurring billing is enabled.
- Worker requests require the server-side RETENTION_CRON_SECRET header and service-role credentials. Schedule it from a trusted scheduler (for example Supabase Cron/Edge Function schedule) only after staging validation.

## Required staging checks
1. Apply migration 20261222160000_customer_retention_storage_lifecycle.sql to staging.
2. Deploy the customer-retention-worker Edge Function and set RETENTION_CRON_SECRET.
3. Invoke the worker with the correct secret; unauthenticated calls must return 401.
4. Confirm customer A cannot read or update customer B preferences, occasions, or inbox notifications.
5. Confirm occasion reminders are not emitted unless the customer opted in.
6. Confirm dedupe keys prevent duplicate notifications across repeated worker runs.
7. Verify booking reminders only target confirmed studio bookings around the 24-hour window.
8. Verify storage reminders at 7/3/1 days, grace transition, expiry transition, and renewal via Paystack.
9. Confirm expiry never deletes gallery/photo objects or private archives.
10. Confirm no production migration or function deployment occurs before approval.
