import React, { useEffect } from "react";
import { Stack, useRouter } from "expo-router";
import * as Notifications from "expo-notifications";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "../src/auth/AuthProvider";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { resolveNotificationDestination } from "../src/notifications/navigation";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false
  })
});

// React Native 0.76 is paired with React 18; Expo Router's transitive React 19
// type declaration can otherwise make Stack fail JSX type-checking in this monorepo.
const RouterStack = Stack as unknown as React.ComponentType<any>;

function NotificationNavigation() {
  const router = useRouter();
  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data ?? {};
      const notificationId = typeof data.notification_id === "string" ? data.notification_id : null;
      const fallbackDestination = resolveNotificationDestination(data.action_path, data.notification_type);
      void (async () => {
        let destination = fallbackDestination;
        if (notificationId) {
          try {
            const client = getSupabaseClient();
            // Older push payloads may not carry notification_type. Read the owner's
            // inbox row so legacy /studio links still land in the right section.
            const { data: item } = await client.from("studio_notifications")
              .select("notification_type,action_path")
              .eq("id", notificationId)
              .maybeSingle();
            if (item) destination = resolveNotificationDestination(item.action_path, item.notification_type);
            await client.rpc("mark_studio_notification_read", { p_notification_id: notificationId });
          } catch {
            // Navigation should still work from the safe push-payload fallback.
          }
        }
        router.replace({ pathname: "/", params: { destination, notificationEvent: String(Date.now()) } });
      })();
    });
    return () => subscription.remove();
  }, [router]);
  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NotificationNavigation />
        <RouterStack screenOptions={{ headerShown: false }} />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
