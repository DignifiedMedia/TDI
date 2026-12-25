import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, KeyboardAvoidingView, Platform, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { completeSupabaseAuthCallback } from "../auth/completeAuthCallback";
import { useAuth } from "../auth/AuthProvider";
import { BrandLogo } from "../components/BrandLogo";

WebBrowser.maybeCompleteAuthSession();

export function AuthScreen({ onContinueAsGuest }: { onContinueAsGuest: () => void }) {
  const { authError } = useAuth();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const entrance = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(entrance, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [entrance]);

  async function submit() {
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setMessage("Enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setMessage("Your password must contain at least 8 characters.");
      return;
    }
    if (mode === "signup" && !name.trim()) {
      setMessage("Enter your full name to create an account.");
      return;
    }
    if (mode === "signup" && password !== confirmPassword) {
      setMessage("Your passwords do not match.");
      return;
    }

    setBusy(true);
    setMessage(null);
    try {
      const supabase = getSupabaseClient();
      const result = mode === "signup"
        ? await supabase.auth.signUp({
            email: normalizedEmail,
            password,
            options: {
              data: { display_name: name.trim(), full_name: name.trim() }
            }
          })
        : await supabase.auth.signInWithPassword({ email: normalizedEmail, password });

      if (result.error) throw result.error;
      if (mode === "signup" && !result.data.session) {
        setMessage("Your account was created, but Supabase did not return a sign-in session. The Dignified Media Auth project must have Email > Confirm email turned off for instant access. Please try again after that setting is changed.");
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function googleSignIn() {
    setBusy(true);
    setMessage(null);
    try {
      const supabase = getSupabaseClient();
      // This URI must also be listed under Supabase Auth > URL Configuration.
      // The app.json scheme is "dignified", so release builds return to this app.
      const redirectTo = Linking.createURL("auth/callback");
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          queryParams: { prompt: "select_account" }
        }
      });
      if (error) throw error;
      if (!data.url) throw new Error("Supabase did not return a Google sign-in URL.");

      const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);

      if (result.type === "cancel") {
        setMessage("Google sign-in was cancelled.");
        return;
      }
      if (result.type === "locked") {
        setMessage("A Google sign-in window is already open. Finish or close that window first.");
        return;
      }

      // iOS normally returns the URL here. Android can return "dismiss" after
      // its Custom Tab hands the deep link to the app; AuthProvider listens for
      // that URL and performs the same exchange.
      if (result.type === "success") {
        await completeSupabaseAuthCallback(result.url);
      }

      // Give the deep-link listener time to exchange the PKCE code on Android.
      // This also verifies that the callback really created a Supabase session.
      const deadline = Date.now() + 4500;
      let hasSession = false;
      while (Date.now() < deadline) {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (sessionData.session) {
          hasSession = true;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 200));
      }

      if (!hasSession) {
        throw new Error(
          "Google returned to the app without creating a session. Check that Google is enabled in Supabase, its OAuth client ID and secret are correct, and dignified://auth/callback is allowed in Supabase Auth redirects."
        );
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Google sign-in could not be completed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword() {
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(normalizedEmail)) {
      setMessage("Enter your email address first.");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const { error } = await getSupabaseClient().auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo: Linking.createURL("auth/callback")
      });
      if (error) throw error;
      setMessage("If an account exists for this address, a password reset link has been sent.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }

  function changeMode() {
    setMode(current => current === "signin" ? "signup" : "signin");
    setMessage(null);
    setConfirmPassword("");
  }

  return (
    <SafeAreaView style={s.page}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.flex}>
        <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
          <Animated.View style={[s.content, { opacity: entrance, transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }]}>
            <View style={s.brandBlock}>
              <BrandLogo size={88} />
              <Text style={s.brand}>DIGNIFIED MEDIA STUDIOS</Text>
              <Text style={s.eyebrow}>YOUR MOMENTS, BEAUTIFULLY KEPT</Text>
            </View>
            <Text style={s.title}>{mode === "signin" ? "Welcome back" : "Create your account"}</Text>
            <Text style={s.copy}>{mode === "signup" ? "Create your account and go straight to the Dignified Media feed. Your private galleries and bookings stay protected inside your account." : "Sign in to book shoots, access your private galleries and manage your photography experience."}</Text>

            <Pressable disabled={busy} onPress={googleSignIn} style={[s.google, busy && s.disabled]}>
              <Text style={s.googleText}>G   Continue with Google</Text>
            </Pressable>
            <View style={s.or}><View style={s.line}/><Text style={s.orText}>OR WITH EMAIL</Text><View style={s.line}/></View>

            {mode === "signup" && (
              <TextInput value={name} onChangeText={setName} placeholder="Full name" autoCapitalize="words" autoComplete="name" returnKeyType="next" style={s.input} />
            )}
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email address"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              returnKeyType="next"
              style={s.input}
            />
            <View style={s.passwordRow}>
              <TextInput
                value={password}
                onChangeText={setPassword}
                placeholder="Password (at least 8 characters)"
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete={mode === "signup" ? "new-password" : "current-password"}
                textContentType={mode === "signup" ? "newPassword" : "password"}
                returnKeyType={mode === "signup" ? "next" : "done"}
                style={s.passwordInput}
              />
              <Pressable onPress={() => setShowPassword(value => !value)} hitSlop={8}>
                <Text style={s.visibility}>{showPassword ? "HIDE" : "SHOW"}</Text>
              </Pressable>
            </View>
            {mode === "signup" && (
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Confirm password"
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="done"
                style={s.input}
              />
            )}
            {mode === "signin" && <Pressable disabled={busy} onPress={resetPassword}><Text style={s.forgot}>Forgot password?</Text></Pressable>}

            {(message || authError) && <Text accessibilityRole="alert" style={s.message}>{message || authError}</Text>}
            <Pressable disabled={busy} onPress={submit} style={[s.primary, busy && s.disabled]}>
              {busy ? <ActivityIndicator color="#FFF"/> : <Text style={s.primaryText}>{mode === "signin" ? "Sign in" : "Create account"}</Text>}
            </Pressable>
            <Pressable disabled={busy} onPress={changeMode}><Text style={s.switch}>{mode === "signin" ? "New here? Create an account" : "Already have an account? Sign in"}</Text></Pressable>
            <Pressable disabled={busy} onPress={onContinueAsGuest}><Text style={s.guest}>Continue exploring public photography</Text></Pressable>
            <Text style={s.legal}>Your account keeps your bookings and private photographs secure.</Text>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  flex:{flex:1},page:{flex:1,backgroundColor:"#F7F7F5"},scroll:{flexGrow:1,justifyContent:"center"},content:{justifyContent:"center",paddingHorizontal:26,paddingVertical:34},
  brandBlock:{marginBottom:24,alignItems:"flex-start"},brand:{color:"#22283E",fontSize:13,fontWeight:"900",letterSpacing:2},eyebrow:{color:"#F5C65C",fontSize:10,fontWeight:"800",letterSpacing:1.5,marginTop:12},
  title:{fontSize:32,fontWeight:"800",color:"#22283E",marginTop:8},copy:{fontSize:14,lineHeight:22,color:"#737985",marginTop:10,marginBottom:24},
  google:{height:54,borderWidth:1,borderColor:"#DADDE2",borderRadius:12,alignItems:"center",justifyContent:"center",backgroundColor:"#FFF"},googleText:{fontSize:15,fontWeight:"700",color:"#202633"},
  or:{flexDirection:"row",alignItems:"center",gap:12,marginVertical:20},line:{flex:1,height:1,backgroundColor:"#E1E3E6"},orText:{fontSize:10,color:"#8A8F99",letterSpacing:1,fontWeight:"700"},
  input:{height:54,borderWidth:1,borderColor:"#E0E2E5",borderRadius:12,paddingHorizontal:15,backgroundColor:"#FFF",fontSize:15,marginBottom:12,color:"#22283E"},
  passwordRow:{height:54,borderWidth:1,borderColor:"#E0E2E5",borderRadius:12,paddingLeft:15,paddingRight:14,backgroundColor:"#FFF",flexDirection:"row",alignItems:"center",marginBottom:12},
  passwordInput:{flex:1,height:52,fontSize:15,color:"#22283E"},visibility:{fontSize:10,fontWeight:"900",letterSpacing:1,color:"#C69A3B",padding:6},
  forgot:{textAlign:"right",color:"#C69A3B",fontSize:13,fontWeight:"700",marginBottom:14},primary:{height:54,borderRadius:12,backgroundColor:"#22283E",alignItems:"center",justifyContent:"center",marginTop:8},primaryText:{color:"#FFF",fontSize:15,fontWeight:"800"},
  disabled:{opacity:.6},switch:{textAlign:"center",color:"#C69A3B",fontWeight:"800",fontSize:14,marginTop:22},guest:{textAlign:"center",color:"#737985",fontWeight:"700",fontSize:12,marginTop:18},message:{color:"#9A3838",fontSize:12,lineHeight:18,marginBottom:12},legal:{textAlign:"center",color:"#969BA4",fontSize:11,marginTop:24,lineHeight:17}
});
