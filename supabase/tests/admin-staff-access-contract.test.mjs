import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const migration = readFileSync("supabase/migrations/20261225110000_studio_staff_access_roles.sql", "utf8");
const edgeFunction = readFileSync("supabase/functions/admin-staff-access/index.ts", "utf8");
const teamPage = readFileSync("admin-app/app/team/page.tsx", "utf8");
const feedPage = readFileSync("admin-app/app/feed/page.tsx", "utf8");

test("staff roles extend the existing studio role enum without changing TDI roles", () => {
  assert.match(migration, /add value if not exists 'moderator'/);
  assert.match(migration, /add value if not exists 'finance'/);
  assert.match(migration, /'manager','photographer','editor','support_agent','moderator','finance'/);
});

test("staff membership read access remains RLS-controlled", () => {
  assert.match(migration, /alter table public\.staff_access_audit enable row level security/);
  assert.match(migration, /revoke all on table public\.staff_access_audit from public, anon, authenticated/);
  assert.match(migration, /grant select on public\.staff_memberships to authenticated/);
  assert.match(migration, /create policy staff_memberships_manager_read[\s\S]*has_studio_staff_role\(array\['owner','manager'\]/);
  assert.match(migration, /memberships_read_self/);
});

test("photographers only read bookings assigned to their own user id", () => {
  assert.match(migration, /has_studio_staff_role\(array\['photographer'\][\s\S]*assigned_photographer_id = auth\.uid\(\) or assigned_photographer = auth\.uid\(\)/);
});

test("chat and message policies are limited to owner, manager and support agent", () => {
  const chatRoles = /array\['owner','manager','support_agent'\]/g;
  assert.ok((migration.match(chatRoles) ?? []).length >= 5);
  assert.match(migration, /drop policy if exists conversations_staff_read/);
  assert.match(migration, /drop policy if exists messages_staff_create/);
});

test("moderator and finance roles receive only their intended policy helpers", () => {
  assert.match(migration, /is_studio_feed_moderator[\s\S]*array\['owner','manager','moderator'\]/);
  assert.match(migration, /is_studio_finance_staff[\s\S]*array\['owner','manager','finance'\]/);
  assert.match(migration, /create policy payments_staff_read[\s\S]*is_studio_finance_staff/);
  assert.match(migration, /create policy studio_print_orders_staff_update[\s\S]*array\['owner','manager'\]/);
});

test("role grants and audit records are atomic and owner-only", () => {
  assert.match(migration, /create or replace function public\.manage_studio_staff_membership/);
  assert.match(migration, /STUDIO_OWNER_REQUIRED/);
  assert.match(migration, /OWNER_MEMBERSHIP_PROTECTED/);
  assert.match(migration, /insert into public\.staff_access_audit/);
  assert.match(migration, /revoke all on function public\.manage_studio_staff_membership/);
  assert.match(migration, /grant execute on function public\.manage_studio_staff_membership[\s\S]*to authenticated/);
});

test("staff access Edge Function authenticates caller and invokes only owner-checked RPC", () => {
  assert.match(edgeFunction, /userClient\.auth\.getUser\(\)/);
  assert.match(edgeFunction, /\.eq\("role", "owner"\)/);
  assert.match(edgeFunction, /inviteUserByEmail/);
  assert.match(edgeFunction, /userClient\.rpc\("manage_studio_staff_membership"/);
  assert.doesNotMatch(edgeFunction, /from\("staff_memberships"\)[\s\S]*\.insert\(/);
  assert.match(edgeFunction, /SUPABASE_SERVICE_ROLE_KEY/);
});

test("team access page is owner-only and moderator is admitted to feed moderation", () => {
  assert.match(teamPage, /StaffAuthGate brand="studio" allowedRoles=\{\["owner"\]\}/);
  assert.match(teamPage, /action: "invite"/);
  assert.match(teamPage, /action: "change_role"/);
  assert.match(teamPage, /action: "deactivate"/);
  assert.match(feedPage, /\["owner", "manager", "moderator"\]/);
});

test("finance workspace is isolated and read-only", () => {
  const financePage = readFileSync("admin-app/app/finance/page.tsx", "utf8");
  const operationsPage = readFileSync("admin-app/app/operations/page.tsx", "utf8");
  assert.match(financePage, /StaffAuthGate brand="studio" allowedRoles=\{\["owner", "manager", "finance"\]\}/);
  assert.match(financePage, /from\("payments"\)/);
  assert.match(financePage, /from\("studio_print_orders"\)/);
  assert.doesNotMatch(financePage, /\.update\(/);
  assert.doesNotMatch(operationsPage, /"finance"\]\)\.limit/);
});

test("support staff can read chats and bookings but cannot change booking state", () => {
  const bookingUpdate = migration.match(/create policy bookings_staff_update[\s\S]*?;\n/);
  assert.ok(bookingUpdate);
  assert.match(bookingUpdate[0], /array\['owner','manager'\]/);
  assert.doesNotMatch(bookingUpdate[0], /support_agent|photographer|editor|finance/);
});

test("the admin has distinct chats, orders and owner dashboard routes", () => {
  const workspace = readFileSync("admin-app/app/components/OperationsWorkspace.tsx", "utf8");
  const chatsRoute = readFileSync("admin-app/app/chats/page.tsx", "utf8");
  const ordersRoute = readFileSync("admin-app/app/orders/page.tsx", "utf8");
  const dashboard = readFileSync("admin-app/app/page.tsx", "utf8");
  assert.match(chatsRoute, /OperationsWorkspace view="chats"/);
  assert.match(ordersRoute, /OperationsWorkspace view="orders"/);
  assert.match(workspace, /view === "chats" \? \["owner", "manager", "support_agent"\]/);
  assert.match(workspace, /if \(view === "chats"\)[\s\S]*?setChecked\(true\);\s*return;/);
  assert.match(workspace, /view !== "orders" && <section[^>]*id="customer-support"/);
  assert.match(workspace, /view !== "chats" && <>/);
  assert.match(dashboard, /StaffAuthGate brand="studio" allowedRoles=\{roles\}/);
  assert.match(dashboard, /Upcoming bookings/);
  assert.match(dashboard, /Human handoffs/);
});


const notificationsMigration = readFileSync("supabase/migrations/20261225185000_studio_staff_notifications.sql", "utf8");
const notificationsPage = readFileSync("admin-app/app/notifications/page.tsx", "utf8");

test("staff notifications are isolated by user and read-state-only updates", () => {
  assert.match(notificationsMigration, /create table if not exists public\.studio_staff_notifications/);
  assert.match(notificationsMigration, /user_id=\(select auth\.uid\(\)\)/);
  assert.match(notificationsMigration, /grant update \(read_at\)/);
  assert.match(notificationsMigration, /on conflict \(user_id,dedupe_key\) do nothing/);
  assert.match(notificationsPage, /StaffAuthGate brand="studio" allowedRoles=\{allowedRoles\}/);
  assert.match(notificationsPage, /Mark all read/);
  assert.match(notificationsPage, /studio_staff_notifications/);
});

test("booking, payment, incoming customer-message and announcement triggers create role-scoped alerts", () => {
  assert.match(notificationsMigration, /create trigger studio_staff_new_booking_notification/);
  assert.match(notificationsMigration, /create trigger studio_staff_payment_success_notification/);
  assert.match(notificationsMigration, /create trigger studio_staff_customer_message_notification/);
  assert.match(notificationsMigration, /create trigger studio_announcement_subscriber_notification/);
  assert.match(notificationsMigration, /array\['owner','manager','finance'\]/);
  assert.match(notificationsMigration, /array\['owner','manager','support_agent'\]/);
  assert.match(notificationsMigration, /array\['owner','manager','moderator'\]/);
});

test("customer announcement pushes respect explicit marketing opt-in", () => {
  assert.match(notificationsMigration, /'studio_news'/);
  assert.match(notificationsMigration, /where p\.marketing_messages=true/);
  assert.match(notificationsMigration, /new\.post_type <> 'announcement'/);
  assert.match(notificationsMigration, /new\.visibility <> 'public'/);
  assert.match(notificationsPage, /id:"announcement",label:"Announcements"/);
});

test("dashboard and staff navigation expose the notification centre", () => {
  const dashboard = readFileSync("admin-app/app/page.tsx", "utf8");
  const workspace = readFileSync("admin-app/app/components/OperationsWorkspace.tsx", "utf8");
  assert.match(dashboard, /"Unread alerts"/);
  assert.match(dashboard, /href="\/notifications"/);
  assert.match(workspace, /href="\/notifications"/);
});


const customerNotificationMigration = readFileSync("supabase/migrations/20261225190000_studio_customer_notification_inbox.sql", "utf8");
const notificationScreen = readFileSync("dignified-app/src/screens/NotificationInboxScreen.tsx", "utf8");
const settingsScreen = readFileSync("dignified-app/src/screens/SettingsScreen.tsx", "utf8");
const notificationRoute = readFileSync("dignified-app/app/notifications.tsx", "utf8");
const rootLayout = readFileSync("dignified-app/app/_layout.tsx", "utf8");

test("customer notification inbox uses the user's private notification rows and scheduled visibility", () => {
  assert.match(notificationScreen, /from\("studio_notifications"\)/);
  assert.match(notificationScreen, /\.eq\("user_id", user\.id\)/);
  assert.match(notificationScreen, /\.lte\("scheduled_for"/);
  assert.match(notificationScreen, /\.order\("created_at", \{ ascending: false \}\)/);
  assert.match(notificationScreen, /NotificationInboxScreen/);
  assert.match(notificationRoute, /NotificationInboxScreen/);
});

test("customer inbox marks messages through the existing authenticated RPC", () => {
  assert.match(notificationScreen, /rpc\("mark_studio_notification_read"/);
  assert.match(notificationScreen, /Mark all as read/);
  assert.match(customerNotificationMigration, /create policy studio_notifications_mark_own/);
  assert.match(customerNotificationMigration, /grant update \(read_at\)/);
  assert.match(settingsScreen, /onOpenNotifications\?\.\(\)/);
});

test("notification settings opens the inbox while push taps route to a customer destination", () => {
  const root = readFileSync("dignified-app/app/index.tsx", "utf8");
  assert.ok(root.includes('router.push("/notifications")'));
  assert.ok(rootLayout.includes("resolveNotificationDestination"));
  assert.ok(rootLayout.includes("router.replace"));
  assert.ok(notificationRoute.includes("Sign in to view notifications"));
});
});


const scheduledFeedMigration = readFileSync("supabase/migrations/20261225191000_dignified_scheduled_feed_customer_delivery.sql", "utf8");
const customerHomeFeed = readFileSync("dignified-app/src/screens/HomeFeedScreen.tsx", "utf8");

test("scheduled studio posts publish automatically and expired posts never briefly go public", () => {
  assert.ok(scheduledFeedMigration.includes("create extension if not exists pg_cron"));
  assert.ok(scheduledFeedMigration.includes("cron.schedule("));
  assert.ok(scheduledFeedMigration.includes("'* * * * *'"));
  assert.ok(scheduledFeedMigration.includes("source = 'admin'"));
  assert.ok(scheduledFeedMigration.includes("status = 'scheduled'"));
  assert.ok(scheduledFeedMigration.includes("scheduled_at is not null"));
  assert.ok(scheduledFeedMigration.includes("scheduled_at <= v_now"));
  assert.ok(scheduledFeedMigration.includes("status in ('published', 'scheduled')"));
  assert.ok(scheduledFeedMigration.includes("publish_until <= v_now"));
  assert.ok(scheduledFeedMigration.includes("revoke all on function public.publish_due_studio_feed_posts()"));
  assert.ok(scheduledFeedMigration.indexOf("status in ('published', 'scheduled')") < scheduledFeedMigration.indexOf("status = 'scheduled'"));
});

test("customer feed only caches public published posts and refreshes while open", () => {
  assert.ok(customerHomeFeed.includes('.eq("status", "published").eq("visibility", "public")'));
  assert.ok(customerHomeFeed.includes("dignified-media-public-feed-v2"));
  assert.ok(customerHomeFeed.includes('post.status === "published" && post.visibility === "public"'));
  assert.ok(customerHomeFeed.includes("setInterval(() => { void load(); }, 60_000)"));
});


const notificationNavigation = readFileSync("dignified-app/src/notifications/navigation.ts", "utf8");
const customerRetentionWorker = readFileSync("supabase/functions/customer-retention-worker/index.ts", "utf8");

test("customer notification cards open the matching in-app section", () => {
  const root = readFileSync("dignified-app/app/index.tsx", "utf8");
  assert.ok(notificationScreen.includes("onOpenDestination(resolveNotificationDestination"));
  assert.ok(notificationScreen.includes("notificationDestinationLabel"));
  assert.ok(notificationRoute.includes("onOpenDestination={openDestination}"));
  assert.ok(root.includes("initialDestination"));
  assert.ok(root.includes("setBooking(true)"));
  assert.ok(root.includes("destinationTab[initialDestination]"));
  assert.ok(notificationNavigation.includes('path === "/gallery"'));
  assert.ok(notificationNavigation.includes('path === "/chat"'));
  assert.ok(notificationNavigation.includes('type.startsWith("storage_")) return "profile"'));
  assert.ok(notificationNavigation.includes('type.startsWith("booking")) return "booking"'));
});

test("push payloads include notification type and specific customer destinations", () => {
  assert.ok(customerRetentionWorker.includes("notification_type: notification.notification_type"));
  assert.ok(customerRetentionWorker.includes('action_path: "/booking"'));
  assert.ok(customerRetentionWorker.includes('action_path: "/profile"'));
});
