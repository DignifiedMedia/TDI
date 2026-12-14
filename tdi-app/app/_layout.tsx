import React from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { AuthProvider } from "../src/auth/AuthProvider";

const RouterStack = Stack as React.ComponentType<any>;

export default function RootLayout() {
  return <AuthProvider><StatusBar style="dark" /><RouterStack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: "#F7F7F5" } }} /></AuthProvider>;
}
