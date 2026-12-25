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
      const destination = resolveNotificationDestination(data.action_path, data.notification_type);
      if (notificationId) {
        try {
          void getSupabaseClient().rpc("mark_studio_notification_read", { p_notification_id: notificationId });
        } catch {
          // Navigation should still work if the read receipt cannot be updated.
        }
      }
      router.replace({ pathname: "/", params: { destination, notificationEvent: String(Date.now()) } });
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
