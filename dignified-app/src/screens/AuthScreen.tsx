import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, Easing, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { getSupabaseClient } from "@dignified/shared/supabase";
WebBrowser.maybeCompleteAuthSession();

export function AuthScreen({ onSkip }: { onSkip?: () => void }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [busy, setBusy] = useState(false);
  const entrance = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(entrance, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start(); }, [entrance]);
  async function submit() {
    if (!email.trim() || !/^\S+@\S+\.\S+$/.test(email.trim()) || password.length < 8) return Alert.alert("Check your details", "Enter a valid email and a password of at least 8 characters.");
    if (mode === "signup" && !name.trim()) return Alert.alert("Name required", "Enter your full name to create an account.");
    setBusy(true);
    try {
      const supabase = getSupabaseClient();
      const result = mode === "signup"
        ? await supabase.auth.signUp({ email: email.trim(), password, options: { data: { display_name: name.trim(), full_name: name.trim() } } })
        : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;
      if (mode === "signup" && !result.data.session) Alert.alert("Confirm your email", "We sent a confirmation link. Confirm your email before signing in.");
    } catch (error) { Alert.alert("Authentication failed", error instanceof Error ? error.message : "Please try again."); }
    finally { setBusy(false); }
  }
  async function googleSignIn() {
    setBusy(true);
    try {
      const supabase = getSupabaseClient(); const redirectTo = Linking.createURL("auth/callback");
      const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo, skipBrowserRedirect: true } });
      if (error) throw error;
      if (!data.url) throw new Error("Google sign-in URL was not returned.");
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type === "success") {
        const params = Linking.parse(result.url).queryParams ?? {};
        const code = typeof params.code === "string" ? params.code : undefined;
        if (code) { const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code); if (exchangeError) throw exchangeError; }
        else {
          const access_token = typeof params.access_token === "string" ? params.access_token : undefined;
          const refresh_token = typeof params.refresh_token === "string" ? params.refresh_token : undefined;
          if (!access_token || !refresh_token) throw new Error("No session returned. Check the Supabase redirect URL allow-list.");
          const { error: sessionError } = await supabase.auth.setSession({ access_token, refresh_token }); if (sessionError) throw sessionError;
        }
      }
    } catch (error) { Alert.alert("Google sign-in failed", error instanceof Error ? error.message : "Please try again."); }
    finally { setBusy(false); }
  }
  async function resetPassword() {
    if (!email.trim()) return Alert.alert("Email required", "Enter your email address first.");
    setBusy(true);
    try { const { error } = await getSupabaseClient().auth.resetPasswordForEmail(email.trim(), { redirectTo: Linking.createURL("reset-password") }); if (error) throw error; Alert.alert("Check your email", "If an account exists for this address, a reset link has been sent."); }
    catch (error) { Alert.alert("Could not send reset link", error instanceof Error ? error.message : "Please try again."); }
    finally { setBusy(false); }
  }
  return <SafeAreaView style={s.page}><KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.flex}>
    <Animated.View style={[s.content, { opacity: entrance, transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }]}>
      <Text style={s.brand}>DIGNIFIED MEDIA STUDIOS</Text><Text style={s.eyebrow}>YOUR MOMENTS, BEAUTIFULLY KEPT</Text>
      <Text style={s.title}>{mode === "signin" ? "Welcome back" : "Create your account"}</Text><Text style={s.copy}>Sign in to book shoots, access your private galleries and manage your photography experience.</Text>
      <Pressable disabled={busy} onPress={googleSignIn} style={s.google}><Text style={s.googleText}>G   Continue with Google</Text></Pressable>
      <View style={s.or}><View style={s.line}/><Text style={s.orText}>OR WITH EMAIL</Text><View style={s.line}/></View>
      {mode === "signup" && <TextInput value={name} onChangeText={setName} placeholder="Full name" autoCapitalize="words" style={s.input}/>}
      <TextInput value={email} onChangeText={setEmail} placeholder="Email address" autoCapitalize="none" keyboardType="email-address" autoComplete="email" style={s.input}/>
      <TextInput value={password} onChangeText={setPassword} placeholder="Password (at least 8 characters)" secureTextEntry autoComplete={mode === "signup" ? "new-password" : "current-password"} style={s.input}/>
      {mode === "signin" && <Pressable disabled={busy} onPress={resetPassword}><Text style={s.forgot}>Forgot password?</Text></Pressable>}
      <Pressable disabled={busy} onPress={submit} style={[s.primary, busy && s.disabled]}>{busy ? <ActivityIndicator color="#FFF"/> : <Text style={s.primaryText}>{mode === "signin" ? "Sign in" : "Create account"}</Text>}</Pressable>
      <Pressable disabled={busy} onPress={() => setMode(mode === "signin" ? "signup" : "signin")}><Text style={s.switch}>{mode === "signin" ? "New here? Create an account" : "Already have an account? Sign in"}</Text></Pressable>
      {onSkip && <Pressable disabled={busy} onPress={onSkip} style={s.skip}><Text style={s.skipText}>Skip sign up for now</Text></Pressable>}
      <Text style={s.legal}>Your account keeps your bookings and private photographs secure.</Text>
    </Animated.View>
  </KeyboardAvoidingView></SafeAreaView>;
}
const s = StyleSheet.create({
 flex:{flex:1}, page:{flex:1,backgroundColor:"#F7F7F5"}, content:{flex:1,justifyContent:"center",paddingHorizontal:26,paddingVertical:30},
 brand:{color:"#17243D",fontSize:13,fontWeight:"900",letterSpacing:2},eyebrow:{color:"#B38A48",fontSize:10,fontWeight:"800",letterSpacing:1.5,marginTop:32},
 title:{fontSize:32,fontWeight:"800",color:"#17243D",marginTop:12},copy:{fontSize:14,lineHeight:22,color:"#737985",marginTop:10,marginBottom:24},
 google:{height:54,borderWidth:1,borderColor:"#DADDE2",borderRadius:12,alignItems:"center",justifyContent:"center",backgroundColor:"#FFF"},googleText:{fontSize:15,fontWeight:"700",color:"#202633"},
 or:{flexDirection:"row",alignItems:"center",gap:12,marginVertical:20},line:{flex:1,height:1,backgroundColor:"#E1E3E6"},orText:{fontSize:10,color:"#8A8F99",letterSpacing:1,fontWeight:"700"},
 input:{height:54,borderWidth:1,borderColor:"#E0E2E5",borderRadius:12,paddingHorizontal:15,backgroundColor:"#FFF",fontSize:15,marginBottom:12,color:"#17243D"},
 forgot:{textAlign:"right",color:"#9B743A",fontSize:13,fontWeight:"700",marginBottom:14},primary:{height:54,borderRadius:12,backgroundColor:"#17243D",alignItems:"center",justifyContent:"center",marginTop:8},primaryText:{color:"#FFF",fontSize:15,fontWeight:"800"},
 disabled:{opacity:.6},switch:{textAlign:"center",color:"#9B743A",fontWeight:"800",fontSize:14,marginTop:22},skip:{alignItems:"center",paddingVertical:14,marginTop:4},skipText:{color:"#737985",fontSize:13,fontWeight:"700",textDecorationLine:"underline"},legal:{textAlign:"center",color:"#969BA4",fontSize:11,marginTop:24,lineHeight:17}
});
