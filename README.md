# Dignified Media + TDI

Monorepo for `dignified-app` (Android-first client), `tdi-app` (student app pending feature approval), `admin-app` (unified staff admin), `shared` (theme/auth client), and `supabase` (migrations/functions).

All work starts on `test/phase-1-foundation`. Never commit directly to `main`, deploy production migrations, or merge without explicit owner approval. Use a dedicated Supabase test project. Never expose service-role or Paystack secret keys in client apps.

Phase 1: authentication/roles, admin, bookings, server-verified Paystack payments, delivered galleries, secure web share links, and chat.
