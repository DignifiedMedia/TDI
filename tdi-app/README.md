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

## Android builds and OTA updates
- OTA updates are configured to check automatically when the app starts (`ON_LOAD`) and download compatible JS/assets updates.
- The app uses `runtimeVersion.policy = appVersion`: publish OTA updates only to binaries with the matching app version/runtime.
- Create/link the EAS project once: run `eas login`, then `eas update:configure` from this directory. This writes the real EAS project ID and update URL into app configuration. Do not invent or commit a placeholder project ID.
- Build an internal Android APK with `eas build --platform android --profile preview`; install this build to test the preview channel.
- Build the Play Store Android App Bundle with `eas build --platform android --profile production`.
- Publish compatible preview updates with `eas update --channel preview --message "Describe the update"`.
- Publish production updates with `eas update --channel production --message "Describe the update"` only after approval and testing.
- Changes to native modules, Android permissions, app config/native code, or SDK versions require a new Android build and store release; OTA cannot replace those binary changes.
- EAS project linking and a first preview/production binary are still required before OTA delivery can work on installed devices.

Never put Supabase secret/service-role keys in the app. OAuth provider credentials and redirect allowlists must be configured in Supabase. This app uses the existing TDI project; it does not create a separate database.
