import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { getSupabaseClient } from "@dignified/shared/supabase";

export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ code?: string | string[] }>();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(true);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let active = true;
    async function prepareRecovery() {
      try {
        const code = Array.isArray(params.code) ? params.code[0] : params.code;
        if (code) {
          const { error } = await getSupabaseClient().auth.exchangeCodeForSession(code);
          if (error) throw error;
        }
        const { data, error } = await getSupabaseClient().auth.getSession();
        if (error) throw error;
        if (!data.session) throw new Error("This password-reset link is invalid or has expired. Request a new link from the sign-in screen.");
        if (active) setReady(true);
      } catch (error) {
        if (active) Alert.alert("Reset link unavailable", error instanceof Error ? error.message : "Request a new password-reset link.");
      } finally {
        if (active) setBusy(false);
      }
    }
    void prepareRecovery();
    return () => { active = false; };
  }, [params.code]);

  async function savePassword() {
    if (password.length < 8) {
      Alert.alert("Password too short", "Choose a password with at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      Alert.alert("Passwords do not match", "Enter the same password in both fields.");
      return;
    }
    setBusy(true);
    try {
      const { error } = await getSupabaseClient().auth.updateUser({ password });
      if (error) throw error;
      Alert.alert("Password updated", "Your password has been changed. You can now continue to TDI.", [
        { text: "Continue", onPress: () => router.replace("/") },
      ]);
    } catch (error) {
      Alert.alert("Could not update password", error instanceof Error ? error.message : "Please request a new reset link and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.page}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View style={styles.content}>
          <Text style={styles.brand}>THE DIGNIFIED INSTITUTE</Text>
          <Text style={styles.title}>Create a new password</Text>
          <Text style={styles.copy}>Choose a strong password to secure your TDI account.</Text>
          {busy && !ready ? <ActivityIndicator color="#A17A3D" /> : ready ? (
            <>
              <TextInput value={password} onChangeText={setPassword} placeholder="New password (at least 8 characters)" secureTextEntry autoCapitalize="none" style={styles.input} />
              <TextInput value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Confirm new password" secureTextEntry autoCapitalize="none" style={styles.input} />
              <Pressable disabled={busy} onPress={savePassword} style={[styles.button, busy && styles.disabled]}>
                {busy ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>Save new password</Text>}
              </Pressable>
            </>
          ) : (
            <Pressable onPress={() => router.replace("/")} style={styles.button}>
              <Text style={styles.buttonText}>Return to sign in</Text>
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  page: { flex: 1, backgroundColor: "#F7F7F5" },
  content: { flex: 1, justifyContent: "center", paddingHorizontal: 26, paddingVertical: 36 },
  brand: { color: "#17243D", fontSize: 13, fontWeight: "800", letterSpacing: 2 },
  title: { color: "#17243D", fontSize: 30, fontWeight: "700", marginTop: 34 },
  copy: { color: "#737985", fontSize: 15, lineHeight: 23, marginTop: 10, marginBottom: 26 },
  input: { height: 54, borderWidth: 1, borderColor: "#E0E2E5", borderRadius: 12, paddingHorizontal: 15, backgroundColor: "#FFF", fontSize: 15, marginBottom: 12, color: "#17243D" },
  button: { height: 54, borderRadius: 12, backgroundColor: "#17243D", alignItems: "center", justifyContent: "center", marginTop: 8 },
  buttonText: { color: "#FFF", fontSize: 15, fontWeight: "700" },
  disabled: { opacity: 0.6 },
});
