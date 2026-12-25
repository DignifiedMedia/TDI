export type NotificationDestination = "home" | "booking" | "gallery" | "chat" | "profile";

export function parseNotificationDestination(value: unknown): NotificationDestination | null {
  switch (value) {
    case "home":
    case "booking":
    case "gallery":
    case "chat":
    case "profile":
      return value;
    default:
      return null;
  }
}

/**
 * Convert database/push notification metadata into a known in-app destination.
 * Never pass a server-provided path directly to Expo Router.
 */
export function resolveNotificationDestination(
  actionPath: unknown,
  notificationType: unknown
): NotificationDestination {
  const rawPath = typeof actionPath === "string"
    ? actionPath.trim().toLowerCase().split(/[?#]/, 1)[0]
    : "";
  let path = rawPath || "/";
  while (path.length > 1 && path.endsWith("/")) path = path.slice(0, -1);
  const type = typeof notificationType === "string" ? notificationType.trim().toLowerCase() : "";

  // Exact, internal paths only. Unknown URLs and paths are never opened directly.
  if (path === "/home" || path === "/feed") return "home";
  if (path === "/gallery" || path === "/galleries") return "gallery";
  if (path === "/chat" || path === "/chats" || path === "/support") return "chat";
  if (path === "/booking" || path === "/bookings") return "booking";
  if (path === "/profile" || path === "/account") return "profile";

  // Notification type disambiguates the older generic /studio destination.
  if (type.startsWith("booking")) return "booking";
  if (type.startsWith("gallery")) return "gallery";
  if (type === "new_message" || type.startsWith("message_")) return "chat";
  if (type === "payment_update") return "booking";
  if (type.startsWith("storage_")) return "profile";
  if (type === "occasion_reminder") return "profile";
  if (type === "studio_news") return "home";
  if (type.startsWith("course_") || type === "lesson_reminder" || type === "enrollment_update") return "profile";

  if (path === "/") return "home";
  if (path === "/studio") return "booking";
  return "home";
}

export function notificationDestinationLabel(destination: NotificationDestination): string {
  switch (destination) {
    case "booking": return "View booking";
    case "gallery": return "Open gallery";
    case "chat": return "Open conversation";
    case "profile": return "View your account";
    default: return "Open home feed";
  }
}
