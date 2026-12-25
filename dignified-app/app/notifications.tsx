import React from "react";
import { ActivityIndicator, Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "../src/auth/AuthProvider";
import { NotificationInboxScreen } from "../src/screens/NotificationInboxScreen";
import type { NotificationDestination } from "../src/notifications/navigation";

export default function NotificationsRoute() {
  const router = useRouter();
  const { user, loading } = useAuth();

  if (loading) {
    return <SafeAreaView style={s.page}><ActivityIndicator color="#F5C65C" size="large" /></SafeAreaView>;
  }
  if (!user) {
    return <SafeAreaView style={s.page}>
      <View style={s.card}>
        <Text style={s.title}>Sign in to view notifications</Text>
        <Text style={s.copy}>Your studio updates and booking reminders are private to your Dignified Media account.</Text>
        <Pressable onPress={() => router.replace("/")} style={s.button}><Text style={s.buttonText}>Continue to sign in</Text></Pressable>
      </View>
    </SafeAreaView>;
  }

  const openDestination = (destination: NotificationDestination) => {
    router.replace({ pathname: "/", params: { destination, notificationEvent: String(Date.now()) } });
  };

  return <NotificationInboxScreen onBack={() => router.back()} onOpenDestination={openDestination} />;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F7F8FA", alignItems: "center", justifyContent: "center", padding: 24 },
  card: { width: "100%", backgroundColor: "#FFFFFF", borderRadius: 16, borderWidth: 1, borderColor: "#E2E5EA", padding: 22 },
  title: { color: "#22283E", fontSize: 21, fontWeight: "800" },
  copy: { color: "#747B89", fontSize: 13, lineHeight: 20, marginTop: 9 },
  button: { alignSelf: "flex-start", backgroundColor: "#22283E", borderRadius: 10, paddingHorizontal: 15, paddingVertical: 12, marginTop: 18 },
  buttonText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" }
});
