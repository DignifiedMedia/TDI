import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { getSupabaseClient } from "@dignified/shared/supabase";

const tokenKey = (userId: string) => `dignified.push-token.v1:${userId}`;

export type PushRegistrationResult = { enabled: boolean; reason?: string };

function getProjectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
}

export async function registerStudioPushDevice(userId: string): Promise<PushRegistrationResult> {
  if (!userId) return { enabled: false, reason: "Sign in to enable push notifications." };
  if (!Device.isDevice) return { enabled: false, reason: "Push notifications require a physical Android or iOS device." };
  if (Platform.OS !== "android" && Platform.OS !== "ios") {
    return { enabled: false, reason: "Push notifications are supported on Android and iOS devices." };
  }

  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", {
        name: "Dignified Media updates",
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 150, 250],
        lightColor: "#D7B66D"
      });
    }

    let permission = await Notifications.getPermissionsAsync();
    if (permission.status !== "granted" && permission.canAskAgain) {
      permission = await Notifications.requestPermissionsAsync();
    }
    if (permission.status !== "granted") {
      await unregisterStudioPushDevice(userId).catch(() => {});
      await getSupabaseClient().from("studio_notification_preferences")
        .update({ push_enabled: false }).eq("user_id", userId);
      return { enabled: false, reason: "Allow notifications in your device settings to enable push alerts." };
    }

    const projectId = getProjectId();
    if (!projectId) {
      return {
        enabled: false,
        reason: "Push setup is incomplete. The studio build needs its EXPO_PUBLIC_EAS_PROJECT_ID and Android FCM credentials."
      };
    }

    const token = await Notifications.getExpoPushTokenAsync({ projectId });
    if (!token.data) return { enabled: false, reason: "Your device did not return a push token." };

    const { error } = await getSupabaseClient().rpc("register_studio_push_device", {
      p_expo_push_token: token.data,
      p_platform: Platform.OS,
      p_device_name: Device.modelName ?? null
    });
    if (error) return { enabled: false, reason: error.message };

    await AsyncStorage.setItem(tokenKey(userId), token.data);
    return { enabled: true };
  } catch (error) {
    return {
      enabled: false,
      reason: error instanceof Error ? error.message : "Push registration failed. Please try again."
    };
  }
}

export async function unregisterStudioPushDevice(userId: string): Promise<void> {
  if (!userId) return;
  const key = tokenKey(userId);
  const token = await AsyncStorage.getItem(key);
  if (!token) return;
  const { error } = await getSupabaseClient().rpc("unregister_studio_push_device", {
    p_expo_push_token: token
  });
  if (error) throw error;
  await AsyncStorage.removeItem(key);
}
