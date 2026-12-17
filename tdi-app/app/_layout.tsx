import React from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { AuthProvider } from "../src/auth/AuthProvider";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ErrorBoundaryProps } from "expo-router";

// Keep a route-rendering exception from leaving users on a blank white screen.
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.errorPage}>
      <Text style={styles.brand}>THE DIGNIFIED INSTITUTE</Text>
      <Text style={styles.title}>We couldn't open TDI</Text>
      <Text style={styles.message}>
        Something went wrong while loading this screen. Please try again.
      </Text>
      {__DEV__ ? <Text style={styles.debug}>{error.message}</Text> : null}
      <Pressable accessibilityRole="button" onPress={retry} style={styles.button}>
        <Text style={styles.buttonText}>Try again</Text>
      </Pressable>
    </View>
  );
}

const RouterStack = Stack as unknown as React.ComponentType<any>;

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="dark" />
      <RouterStack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#F7F7F5" } }} />
    </AuthProvider>
  );
}

const styles = StyleSheet.create({
  errorPage: { flex: 1, justifyContent: "center", padding: 28, backgroundColor: "#F7F7F5" },
  brand: { color: "#17243D", fontSize: 12, fontWeight: "800", letterSpacing: 1.8 },
  title: { color: "#17243D", fontSize: 27, fontWeight: "700", marginTop: 28 },
  message: { color: "#737985", fontSize: 15, lineHeight: 23, marginTop: 10 },
  debug: { color: "#A33A35", fontSize: 12, marginTop: 16 },
  button: { height: 52, borderRadius: 12, backgroundColor: "#17243D", alignItems: "center", justifyContent: "center", marginTop: 24 },
  buttonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
});
