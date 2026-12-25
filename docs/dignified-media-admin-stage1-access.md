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


## Staff notifications and announcement delivery

The staff notification centre is available at \`/notifications\` for all active studio staff roles. It shows the 100 most recent booking, payment, customer-message and announcement alerts, supports category and unread filters, and lets each staff member mark individual or all alerts as read. The dashboard includes an unread-alert count. The inbox refreshes periodically and supports manual refresh.

The source-only migration \`supabase/migrations/20261225185000_studio_staff_notifications.sql\` adds a separate staff notification table. Staff can read only rows addressed to their own authenticated user ID and can update only the \`read_at\` column. Event triggers create alerts for owner/manager/support staff on new bookings and incoming customer messages, owner/manager/finance staff on verified payments, and owner/manager/moderator staff when a public announcement is published. An assigned studio photographer or support agent is also included for the matching booking/message event.

Publishing a public Dignified Media post with type \`announcement\` also creates a customer \`studio_news\` inbox/push item only for profiles whose \`studio_notification_preferences.marketing_messages\` preference is explicitly true. Customers who have not opted into marketing notifications are not added to the announcement audience. Existing customer notification RLS and the push-delivery queue are reused; staff alerts remain separate.

This migration has not been applied to the live Supabase project. Do not deploy it until it has been validated on a non-production database. No paid Supabase branch is to be created.


## Customer notification inbox follow-up

The Dignified Media mobile app now has a dedicated \`/notifications\` screen. The **Settings → Notifications → Notification inbox** action opens it, and tapping a push notification opens the inbox as well. It lists the authenticated user's notifications whose \`scheduled_for\` time has arrived, with unread counts, category filters, refresh, individual mark-as-read and mark-all-as-read controls.

The inbox reads only the signed-in user's rows and marks them read through the existing authenticated \`mark_studio_notification_read\` RPC. The source-only migration \`supabase/migrations/20261225190000_studio_customer_notification_inbox.sql\` adds a row-owner update policy and grants update permission only on \`read_at\`, without exposing push-delivery fields to the mobile client.

This migration is not deployed to the live database. Validate it together with the previously added staff-notification migration before any production rollout.


## Scheduled feed publishing in the customer app

The source-only migration `supabase/migrations/20261225191000_dignified_scheduled_feed_customer_delivery.sql` enables `pg_cron` and schedules a database job to run every minute. It publishes due Dignified Media admin posts, archives expired posts before they can be briefly exposed, and excludes client-originated submissions from the scheduler. The database status transition invokes the existing public-announcement trigger, which creates `studio_news` inbox/push notifications only for customers who explicitly enabled marketing messages.

The Dignified Media customer home feed explicitly requests only `brand=studio`, `status=published` and `visibility=public` posts. Its cache version was advanced so old cached records cannot bypass the public-visibility filter, and the feed refreshes approximately once a minute while the screen remains mounted. Customer-side RLS policies remain the server-side access boundary.

The live project currently has no `pg_cron` extension or `cron.job` schedule. This migration is not applied to production, and the earlier staff/customer notification migrations are also still source-controlled only. Scheduled publishing and announcement notifications will become active only after those migrations are validated in a non-production database and then deliberately deployed. No paid Supabase branch is created.


## Customer notification tap-through

Tapping a notification card marks it read without blocking navigation and opens the matching customer section: booking reminders and payment updates open bookings, gallery updates open Gallery, messages open Chat, storage and occasion reminders open the account/profile area, and studio news opens the home feed. Legacy generic `/studio` destinations are resolved using the notification type. Server-provided paths are never passed directly to Expo Router.

Push notification payloads now include the notification type and a customer-facing internal destination. Push taps use the same allowlisted resolver and attempt to mark the corresponding inbox record read through the existing authenticated RPC. The inbox remains available from Settings. These changes are source-controlled on this PR; the updated Android build and Edge Function worker must be deployed before they reach installed production apps.
