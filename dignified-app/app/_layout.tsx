import React from "react";
import { Stack } from "expo-router";
import { AuthProvider } from "../src/auth/AuthProvider";

// React Native 0.76 is paired with React 18; Expo Router's transitive React 19
// type declaration can otherwise make Stack fail JSX type-checking in this monorepo.
const RouterStack = Stack as unknown as React.ComponentType<any>;

export default function RootLayout() {
  return <AuthProvider><RouterStack screenOptions={{ headerShown: false }} /></AuthProvider>;
}
