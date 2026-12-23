import { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { useAuth } from "../auth/AuthProvider";

export function PasswordRecoveryScreen() {
  const router = useRouter();
  const { user, loading, authError, clearRecovery } = useAuth();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  async function updatePassword() {
    if (password.length < 8) {
      setMessage("Use at least 8 characters for your new password.");
      return;
    }
    if (password !== confirmPassword) {
      setMessage("Your passwords do not match.");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await getSupabaseClient().auth.updateUser({ password });
      if (error) throw error;
      clearRecovery();
      router.replace("/");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Your password could not be updated. Open a fresh reset link and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <SafeAreaView style={s.page}><View style={s.center}><ActivityIndicator color="#D7B66D" size="large" /><Text style={s.copy}>Verifying your password reset link…</Text></View></SafeAreaView>;
  if (!user) return <SafeAreaView style={s.page}><View style={s.content}>
    <Text style={s.brand}>DIGNIFIED MEDIA STUDIOS</Text><Text style={s.title}>Reset link unavailable</Text>
    <Text style={s.copy}>{authError || "This password reset link is invalid or has expired. Request a new link from the sign-in screen."}</Text>
    <Pressable onPress={() => router.replace("/")} style={s.primary}><Text style={s.primaryText}>Back to sign in</Text></Pressable>
  </View></SafeAreaView>;

  return <SafeAreaView style={s.page}>
    <KeyboardAvoidingView style={s.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={s.content}>
        <Text style={s.brand}>DIGNIFIED MEDIA STUDIOS</Text>
        <Text style={s.eyebrow}>ACCOUNT SECURITY</Text>
        <Text style={s.title}>Create a new password</Text>
        <Text style={s.copy}>Choose a strong password to secure your Dignified Media account.</Text>
        <TextInput value={password} onChangeText={setPassword} placeholder="New password (at least 8 characters)" secureTextEntry={!showPassword} autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" style={s.input} />
        <TextInput value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Confirm new password" secureTextEntry={!showPassword} autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" style={s.input} />
        <Pressable onPress={() => setShowPassword(value => !value)}><Text style={s.show}>{showPassword ? "HIDE PASSWORD" : "SHOW PASSWORD"}</Text></Pressable>
        {message && <Text accessibilityRole="alert" style={s.error}>{message}</Text>}
        <Pressable disabled={busy} onPress={updatePassword} style={[s.primary,busy&&s.disabled]}>{busy ? <ActivityIndicator color="#FFF" /> : <Text style={s.primaryText}>Update password</Text>}</Pressable>
      </View>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const s=StyleSheet.create({
  flex:{flex:1},page:{flex:1,backgroundColor:"#F7F7F5"},center:{flex:1,alignItems:"center",justifyContent:"center",padding:28},
  content:{flex:1,justifyContent:"center",paddingHorizontal:26,paddingVertical:30},brand:{color:"#17243D",fontSize:13,fontWeight:"900",letterSpacing:2},eyebrow:{color:"#B38A48",fontSize:10,fontWeight:"800",letterSpacing:1.5,marginTop:32},
  title:{fontSize:30,fontWeight:"800",color:"#17243D",marginTop:12},copy:{fontSize:14,lineHeight:22,color:"#737985",marginTop:10,marginBottom:24},
  input:{height:54,borderWidth:1,borderColor:"#E0E2E5",borderRadius:12,paddingHorizontal:15,backgroundColor:"#FFF",fontSize:15,marginBottom:12,color:"#17243D"},
  show:{textAlign:"right",color:"#9B743A",fontSize:10,fontWeight:"900",letterSpacing:1,marginBottom:14},error:{color:"#9A3838",fontSize:12,lineHeight:18,marginBottom:12},
  primary:{height:54,borderRadius:12,backgroundColor:"#17243D",alignItems:"center",justifyContent:"center",marginTop:8},primaryText:{color:"#FFF",fontSize:15,fontWeight:"800"},disabled:{opacity:.6}
});
