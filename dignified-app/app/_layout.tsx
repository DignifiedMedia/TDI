import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Stack } from "expo-router";
import { AuthProvider, useAuth } from "../src/auth/AuthProvider";
import { AuthScreen } from "../src/screens/AuthScreen";

function AppGate() {
  const { user, loading } = useAuth();
  const [guest, setGuest] = useState(false);
  if (loading) return <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: "#F7F7F5" }}><ActivityIndicator color="#B38A48" size="large" /></View>;
  if (!user && !guest) return <AuthScreen onSkip={() => setGuest(true)} />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
export default function RootLayout() {
  return <AuthProvider><AppGate /></AuthProvider>;
}
