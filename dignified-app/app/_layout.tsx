import React from "react";
import { Stack } from "expo-router";

// Expo SDK 52 and the workspace admin app currently resolve different React
// type majors. Keep the router runtime component while narrowing its JSX type
// at this app boundary; runtime behavior is unchanged.
const RouterStack = Stack as React.ComponentType<any>;

export default function RootLayout() {
  return <RouterStack screenOptions={{ headerShown: false }} />;
}
