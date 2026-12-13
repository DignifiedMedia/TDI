# Dignified Media + TDI

Monorepo for the Dignified Media customer app, the TDI photography customer app, staff administration, shared UI/auth utilities, and Supabase migrations.

All GitHub work starts on `test/phase-1-foundation`. Never commit directly to `main`, deploy database changes, or merge without explicit owner approval. TDI uses its existing Supabase project directly. Do not create a separate Supabase test project unless the owner asks. Payment provider integration is out of scope until explicitly approved.

## TDI customer app

Android-first photography customer experience. Phase 1 starts with Google and email authentication. Follow-on customer features: browse shoot packages, choose date/time availability, book sessions, track booking status, access private photo galleries, download delivered images, and contact the studio.

Never expose Supabase secret/service-role credentials in client apps.
