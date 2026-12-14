# Unified Admin Workflows

## Workspace model
One staff web workspace serves Dignified Media Studios and The Dignified Institute. A signed-in staff member can only see brands and queues authorized by their server-side staff membership.

## Studio operations
- Booking desk: new requests, availability conflicts, approval, assignment, rescheduling and cancellation.
- Session pipeline: requested → confirmed → shot → editing → ready.
- Gallery delivery: create a gallery for a booking, upload originals/previews, review, publish, create expiring/password-protected shares and revoke links.
- Payments: reconcile Paystack references, verified deposits, outstanding balances, refunds and exceptions.
- Client support: inbox, staff assignment, human handoff, attachments and resolution.
- Archive: retention eligibility, paid retrieval and audit trail.
- Reporting: booking conversion, revenue, outstanding payments, delivery turnaround and storage use.

## TDI operations
- Course authoring: course, module, lesson and material management.
- Publishing: draft review, publish/archive, course pricing and visibility.
- Enrollment desk: free enrollments, paid enrollment confirmation, cancellation and student support.
- Learning analytics: active learners, completion, lesson engagement and overdue assignments.
- Certificates: eligibility review, issuance and revocation audit.

## Roles
- Owner: cross-brand governance and role provisioning.
- Manager: assigned brand's operations and team oversight.
- Photographer/editor: studio work assigned to their membership and photo permissions.
- Support agent: client conversations and minimum necessary client information.
- Institute staff: TDI courses, enrollments, learning materials and student services.

## Security requirements
- Never use a client-side brand selector as authorization.
- Enforce role and brand scope in RLS and server functions.
- No staff membership self-enrollment; owner provisions memberships.
- Private storage buckets and short-lived signed URLs.
- Audit payment, gallery sharing, staff role, enrollment and certificate actions.
- Admin pages must not render fake operational counts or records.
- Sensitive actions require server-side authorization and an audit event.

## Implementation status
The admin information architecture and workflow dashboard are scaffolded. Secure admin sign-in, live data queries, staff provisioning, mutation endpoints and audit logging remain implementation tasks.
