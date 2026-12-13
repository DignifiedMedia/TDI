# TDI Customer App

Android-first customer booking app for The Dignified Institute photography studio.

## First release
- Google sign-in and email/password sign-up, sign-in and password reset.
- Customer home and booking entry point.
- Next: service catalogue, live availability, booking checkout, booking status, private photo galleries, downloads and studio chat.

## Local setup
1. Install workspace dependencies from the repository root with pnpm.
2. Configure `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` using the TDI Supabase project's public URL and publishable/anon key.
3. Enable Google under Supabase Authentication providers and add the app callback URL to allowed redirect URLs.
4. Run `pnpm --dir tdi-app start`.

Never put Supabase secret/service-role keys in the app. OAuth provider credentials and redirect allowlists must be configured in Supabase. This app uses the existing TDI project; it does not create a separate database.
