# Dignified Media Admin — Stage 1 access foundation

## Scope

This stage changes only the Dignified Media staff admin and its shared Supabase backend contract. It does not change the `tdi-app/` package or institute workflows.

The admin remains a separate staff workspace. Customer accounts are not deleted or promoted automatically. Staff access is granted only through a server-verified owner action.

## Studio role mapping

| Admin label | Stored role | Intended access |
|---|---|---|
| Owner | `owner` | Full studio control, team access and audit history |
| Super Admin | `manager` | Studio operations and management; cannot grant or remove owner access |
| Customer Support | `support_agent` | Customer conversations and booking support |
| Photographer | `photographer` | Only bookings assigned to that photographer; studio-photo access flag enabled |
| Photo Editor | `editor` | Gallery correction work and studio-photo access flag enabled |
| Feed Moderator | `moderator` | Feed publishing and moderation |
| Finance | `finance` | Dedicated read-only finance page for payment and print-order records |

Finance cannot change payment status. Provider payment verification remains server-side. Print-order updates remain restricted to owner and manager.

## Invitation and membership flow

1. An owner opens **Admin → Team & Access**.
2. The owner supplies an email and a non-owner studio role.
3. The `admin-staff-access` Edge Function verifies the caller's Supabase session and the existing studio owner membership.
4. New accounts receive a Supabase Auth invitation. Existing Auth accounts can be assigned the studio role without creating another login.
5. The function calls `public.manage_studio_staff_membership` using the owner's JWT. The RPC independently checks the owner role, protects the owner membership, changes the studio membership and writes the audit entry in one database transaction.
6. Deactivation removes only the Dignified Media studio membership. It does not delete the person's customer account or any TDI membership.

The service-role key is used only by the Edge Function and must never be included in the admin web client or mobile app.

## Required deployment configuration

- Apply `supabase/migrations/20261225110000_studio_staff_access_roles.sql` before deploying the Edge Function.
- Deploy `supabase/functions/admin-staff-access/index.ts` with JWT verification enabled.
- Provide the standard Supabase Edge Function secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`.
- Optionally set `DIGNIFIED_ADMIN_INVITE_REDIRECT_URL` to the admin app's invitation destination. If omitted, Supabase uses the project's configured Auth Site URL.
- Add that destination to the Supabase Auth allowed redirect URLs.
- Ensure the admin deployment has `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or the existing anon-key compatibility variable).

Do not deploy the migration or Edge Function until the migration has been validated against a non-production database. This PR is source-controlled only; it does not apply changes to the live Dignified Media project.

## Verification

The GitHub checks cover:
- Dignified Media client typecheck
- Admin app typecheck and production build
- Static regression contracts for role scoping, owner-only access and audit behavior
- Deno typecheck for the staff-access Edge Function

These checks do not replace a database migration test or a live Auth invitation test. Those remain blocked until a non-production test environment is available. No paid Supabase branch is created as part of this stage.

## Admin workspace routes

The Stage 1 admin is split into dedicated workspaces while reusing the existing operational workflows:

- `/` — role-aware dashboard with counts for only the work queues visible to the signed-in staff role.
- `/chats` — customer conversations, message replies and human handoff resolution. The loader fetches only staff membership and conversation data.
- `/orders` — studio calendar, bookings, QR event galleries, guest-upload review, correction requests, archive retrieval, print orders and fulfilment settings. It does not fetch the customer chat inbox.
- `/finance` — read-only payment and print-order review.
- `/feed` — feed publishing and moderation.
- `/team` — owner-only staff invitations, role changes and deactivation.
- `/settings` — studio settings navigation and configuration roadmap.

The legacy `/operations` route remains available as a compatibility view. The new dashboard, Chats and Orders routes are the primary staff navigation.
