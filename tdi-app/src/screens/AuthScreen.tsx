import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, Easing, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { getSupabaseClient } from "../../vendor/shared/supabase/client";
WebBrowser.maybeCompleteAuthSession();

export function AuthScreen({ configurationMissing = false, onSkip }: { configurationMissing?: boolean; onSkip?: () => void }) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const entrance = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(entrance, { toValue: 1, duration: 680, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [entrance]);
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [busy, setBusy] = useState(false);
  async function submit() {
    if (!/^\\S+@\\S+\\.\\S+$/.test(email.trim()) || password.length < 8) return Alert.alert("Check your details", "Enter a valid email and a password of at least 8 characters.");
    if (mode === "signup" && !name.trim()) return Alert.alert("Name required", "Enter your full name to create an account.");
    setBusy(true);
    try {
      const supabase = getSupabaseClient();
      const result = mode === "signup" ? await supabase.auth.signUp({ email: email.trim(), password, options: { data: { display_name: name.trim() } } }) : await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;
      if (mode === "signup" && !result.data.session) Alert.alert("Check your email", "We sent a confirmation link. Confirm your email, then sign in.");
    } catch (e) { Alert.alert("Authentication failed", e instanceof Error ? e.message : "Please try again."); } finally { setBusy(false); }
  }
  async function googleSignIn() {
    setBusy(true);
    try {
      const supabase = getSupabaseClient(); const redirectTo = Linking.createURL("auth/callback");
      const { data, error } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo, skipBrowserRedirect: true } });
      if (error) throw error; if (!data.url) throw new Error("Google sign-in URL was not returned.");
      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
      if (result.type === "success") {
        const parsed = Linking.parse(result.url);
        const params = parsed.queryParams ?? {};
        const code = typeof params.code === "string" ? params.code : undefined;
        if (code) {
          const { error: sessionError } = await supabase.auth.exchangeCodeForSession(code);
          if (sessionError) throw sessionError;
        } else {
          const access_token = typeof params.access_token === "string" ? params.access_token : undefined;
          const refresh_token = typeof params.refresh_token === "string" ? params.refresh_token : undefined;
          if (!access_token || !refresh_token) throw new Error("No session returned. Check the Supabase redirect URL settings.");
          const { error: sessionError } = await supabase.auth.setSession({ access_token, refresh_token });
          if (sessionError) throw sessionError;
        }
      }
    } catch (e) { Alert.alert("Google sign-in failed", e instanceof Error ? e.message : "Please try again."); } finally { setBusy(false); }
  }
  async function resetPassword() {
    if (!email.trim()) return Alert.alert("Email required", "Enter your email address first.");
    setBusy(true); try {
      const { error } = await getSupabaseClient().auth.resetPasswordForEmail(email.trim(), { redirectTo: Linking.createURL("/reset-password") });
      if (error) throw error; Alert.alert("Check your email", "If an account exists for this address, a reset link has been sent.");
    } catch (e) { Alert.alert("Could not send reset link", e instanceof Error ? e.message : "Please try again."); } finally { setBusy(false); }
  }
  if (configurationMissing) return <SafeAreaView style={s.page}><View style={s.setup}><Text style={s.brand}>DIGNIFIED MEDIA</Text><Text style={s.title}>Setup needed</Text><Text style={s.copy}>Add the Supabase URL and public publishable key to the app environment before using account features.</Text>{onSkip && <Pressable onPress={onSkip} style={s.primary}><Text style={s.primaryText}>Continue as guest</Text></Pressable>}</View></SafeAreaView>;
  return <SafeAreaView style={s.page}><KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.flex}><Animated.View style={[s.content, { opacity: entrance, transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }]}>
    <Text style={s.brand}>THE DIGNIFIED INSTITUTE</Text><Text style={s.eyebrow}>YOUR MOMENT. BEAUTIFULLY CAPTURED.</Text>
    <Text style={s.title}>{mode === "signin" ? "Welcome back" : "Create your account"}</Text><Text style={s.copy}>Book your photography session and keep every detail in one place.</Text>
    <Pressable disabled={busy} onPress={googleSignIn} style={s.google}><Text style={s.googleText}>G  Continue with Google</Text></Pressable>
    <View style={s.or}><View style={s.line}/><Text style={s.orText}>OR WITH EMAIL</Text><View style={s.line}/></View>
    {mode === "signup" && <TextInput value={name} onChangeText={setName} placeholder="Full name" style={s.input} autoCapitalize="words" />}
    <TextInput value={email} onChangeText={setEmail} placeholder="Email address" style={s.input} autoCapitalize="none" keyboardType="email-address" />
    <TextInput value={password} onChangeText={setPassword} placeholder="Password (at least 8 characters)" style={s.input} secureTextEntry />
    {mode === "signin" && <Pressable onPress={resetPassword} disabled={busy}><Text style={s.forgot}>Forgot password?</Text></Pressable>}
    <Pressable onPress={submit} disabled={busy} style={[s.primary,busy&&s.disabled]}>{busy?<ActivityIndicator color="#FFF"/>:<Text style={s.primaryText}>{mode==="signin"?"Sign in":"Create account"}</Text>}</Pressable>
    <Pressable onPress={()=>setMode(mode==="signin"?"signup":"signin")} disabled={busy}><Text style={s.switch}>{mode==="signin"?"New here? Create an account":"Already have an account? Sign in"}</Text></Pressable>
    {onSkip && <Pressable disabled={busy} onPress={onSkip} style={s.skip}><Text style={s.skipText}>Skip sign up for now</Text></Pressable>}
    <Text style={s.legal}>By continuing, you agree to our Terms of Service and Privacy Policy.</Text>
  </Animated.View></KeyboardAvoidingView></SafeAreaView>;
}
const s=StyleSheet.create({flex:{flex:1},page:{flex:1,backgroundColor:"#F7F7F5"},setup:{flex:1,justifyContent:"center",paddingHorizontal:26},content:{flex:1,justifyContent:"center",paddingHorizontal:26,paddingVertical:36},brand:{color:"#17243D",fontSize:13,fontWeight:"800",letterSpacing:2},eyebrow:{color:"#A17A3D",fontSize:10,fontWeight:"700",letterSpacing:1.7,marginTop:34},title:{fontSize:32,fontWeight:"700",color:"#17243D",marginTop:12},copy:{fontSize:15,lineHeight:23,color:"#737985",marginTop:10,marginBottom:26},google:{height:54,borderWidth:1,borderColor:"#DADDE2",borderRadius:12,alignItems:"center",justifyContent:"center",backgroundColor:"#FFF",shadowColor:"#17243D",shadowOpacity:0.05,shadowRadius:12,shadowOffset:{width:0,height:5},elevation:2},googleText:{fontSize:15,fontWeight:"600",color:"#202633"},or:{flexDirection:"row",alignItems:"center",gap:12,marginVertical:22},line:{flex:1,height:1,backgroundColor:"#E1E3E6"},orText:{fontSize:10,color:"#8A8F99",letterSpacing:1,fontWeight:"700"},input:{height:54,borderWidth:1,borderColor:"#E0E2E5",borderRadius:12,paddingHorizontal:15,backgroundColor:"#FFF",fontSize:15,marginBottom:12,color:"#17243D"},forgot:{textAlign:"right",color:"#9B743A",fontSize:13,fontWeight:"600",marginBottom:18,marginTop:2},primary:{height:54,borderRadius:12,backgroundColor:"#17243D",alignItems:"center",justifyContent:"center",marginTop:8},primaryText:{color:"#FFF",fontSize:15,fontWeight:"700"},disabled:{opacity:.6},switch:{textAlign:"center",color:"#9B743A",fontWeight:"700",fontSize:14,marginTop:22},skip:{alignItems:"center",paddingVertical:14,marginTop:6},skipText:{color:"#737985",fontSize:13,fontWeight:"700",textDecorationLine:"underline"},legal:{textAlign:"center",color:"#969BA4",fontSize:11,marginTop:32,lineHeight:17}});
