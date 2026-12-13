import { Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { useAuth } from "../auth/AuthProvider";
export function CustomerHome() {
  const { user } = useAuth();
  async function signOut() { await getSupabaseClient().auth.signOut(); }
  const displayName = user?.user_metadata?.display_name || user?.user_metadata?.full_name || user?.email?.split("@")[0] || "there";
  return <SafeAreaView style={s.page}><View style={s.header}><Text style={s.brand}>TDI</Text><Pressable onPress={signOut}><Text style={s.logout}>Sign out</Text></Pressable></View><View style={s.body}>
    <Text style={s.welcome}>Hello, {displayName}</Text><Text style={s.subtitle}>Your next great photograph starts here.</Text>
    <View style={s.card}><Text style={s.kicker}>PHOTOGRAPHY, MADE PERSONAL</Text><Text style={s.cardTitle}>Let's plan your shoot.</Text><Text style={s.cardCopy}>Choose your session, find a time that works, and let our team take care of the rest.</Text><Pressable style={s.button}><Text style={s.buttonText}>Explore shoot packages</Text></Pressable></View>
    <Text style={s.section}>Your bookings</Text><View style={s.empty}><Text style={s.emptyTitle}>No bookings yet</Text><Text style={s.emptyCopy}>Your confirmed sessions and updates will appear here.</Text></View>
  </View></SafeAreaView>;
}
const s=StyleSheet.create({page:{flex:1,backgroundColor:"#F7F7F5"},header:{height:62,paddingHorizontal:24,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},brand:{fontSize:18,fontWeight:"900",letterSpacing:2,color:"#17243D"},logout:{color:"#9B743A",fontWeight:"700"},body:{padding:24},welcome:{fontSize:27,fontWeight:"700",color:"#17243D"},subtitle:{fontSize:14,color:"#777E89",marginTop:7},card:{backgroundColor:"#17243D",borderRadius:20,padding:22,marginTop:28},kicker:{fontSize:10,letterSpacing:1.5,color:"#D9B979",fontWeight:"700"},cardTitle:{fontSize:25,color:"#FFF",fontWeight:"700",marginTop:14},cardCopy:{fontSize:14,color:"#D4D9E2",lineHeight:22,marginTop:8},button:{backgroundColor:"#D1AE70",borderRadius:10,alignSelf:"flex-start",paddingHorizontal:16,paddingVertical:13,marginTop:20},buttonText:{color:"#17243D",fontWeight:"800"},section:{fontSize:19,fontWeight:"700",color:"#17243D",marginTop:30},empty:{padding:20,borderWidth:1,borderColor:"#E2E4E7",borderRadius:14,marginTop:14,backgroundColor:"#FFF"},emptyTitle:{fontSize:15,fontWeight:"700",color:"#17243D"},emptyCopy:{fontSize:13,color:"#7C828D",marginTop:6,lineHeight:19}});
