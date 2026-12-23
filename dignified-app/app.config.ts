import type { ConfigContext, ExpoConfig } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => {
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID || config.extra?.eas?.projectId;
  return {
    ...config,
    name: config.name ?? "Dignified Media",
    slug: config.slug ?? "dignified-media",
    icon: "./assets/brand/app-icon.png",
    splash: {
      ...(config.splash ?? {}),
      image: "./assets/brand/app-icon.png",
      resizeMode: "contain",
      backgroundColor: "#22283E"
    },
    android: {
      ...(config.android ?? {}),
      adaptiveIcon: {
        ...(config.android?.adaptiveIcon ?? {}),
        foregroundImage: "./assets/brand/app-icon.png",
        backgroundColor: "#22283E"
      }
    },
    plugins: [
      ...(config.plugins ?? []).filter((plugin) =>
        (Array.isArray(plugin) ? plugin[0] : plugin) !== "expo-notifications"
      ),
      ["expo-notifications", {
        color: "#F5C65C",
        defaultChannel: "default",
        icon: "./assets/brand/notification-icon.png"
      }]
    ],
    extra: {
      ...config.extra,
      ...(projectId ? { eas: { ...config.extra?.eas, projectId } } : {})
    }
  };
};
