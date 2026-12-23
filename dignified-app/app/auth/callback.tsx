import { useEffect } from "react";
import { ActivityIndicator, Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "../../src/auth/AuthProvider";

export default function AuthCallbackRoute() {
  const router = useRouter();
  const { user, loading, authError, recoveryRequired } = useAuth();

  useEffect(() => {
    if (!loading && user) router.replace(recoveryRequired ? "/reset-password" : "/");
  }, [loading, user, recoveryRequired, router]);

  return <SafeAreaView style={s.page}>
    <View style={s.content}>
      <Text style={s.brand}>DIGNIFIED MEDIA STUDIOS</Text>
      {loading ? <><ActivityIndicator color="#D7B66D" size="large" style={{marginTop:28}}/><Text style={s.copy}>Securing your sign-in…</Text></> : user ? <Text style={s.copy}>Your account is ready. Opening Dignified Media…</Text> : <>
        <Text style={s.title}>We couldn't finish signing you in</Text>
        <Text style={s.copy}>{authError || "The sign-in link may have expired. Return to the app and try again."}</Text>
        <Pressable onPress={() => router.replace("/")} style={s.button}><Text style={s.buttonText}>Back to sign in</Text></Pressable>
      </>}
    </View>
  </SafeAreaView>;
}

const s=StyleSheet.create({
 page:{flex:1,backgroundColor:"#F7F7F5"},content:{flex:1,justifyContent:"center",padding:28},brand:{color:"#17243D",fontSize:13,fontWeight:"900",letterSpacing:2},
 title:{fontSize:28,fontWeight:"800",color:"#17243D",marginTop:28},copy:{fontSize:14,lineHeight:22,color:"#737985",marginTop:14},
 button:{height:52,borderRadius:11,backgroundColor:"#17243D",alignItems:"center",justifyContent:"center",marginTop:12},buttonText:{color:"#FFF",fontWeight:"800"}
});
