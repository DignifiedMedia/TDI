import React, { useState } from "react";
import { Alert, Pressable, SafeAreaView, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { theme } from "@dignified/shared/theme";

const C = theme.colors;
type Props = { onBack: () => void };
const groups = [
  { title: "BOOKING & STUDIO", rows: [["Booking updates","Requests, confirmations and shoot reminders"],["Gallery delivery alerts","Know when new photos are ready"],["Correction updates","Updates on your one-round correction request"],["Payment receipts","Deposits, balances and payment confirmations"]] },
  { title: "GALLERY & MEMORIES", rows: [["Gallery download quality","Choose standard or original quality"],["Automatic downloads","Allow downloads on Wi-Fi only"],["Photo sharing","Manage gallery link sharing"],["Archive reminders","Updates about archived photo availability"],["Storage subscription","Manage your storage plan"],["Dignified Coins","View rewards and coin activity"]] },
  { title: "PRIVACY & SECURITY", rows: [["Login alerts","Alerts for new account sign-ins"],["Profile visibility","Control what other clients can see"],["Active sessions","Review signed-in devices"],["Blocked contacts","Manage blocked accounts"]] },
  { title: "APP PREFERENCES", rows: [["Promotional messages","Offers, vouchers and studio news"],["Product announcements","New studio features and services"],["Quiet hours","Choose when non-urgent alerts are paused"]] }
] as const;

export function SettingsScreen({ onBack }: Props) {
  const [enabled, setEnabled] = useState<Record<string, boolean>>({
    "Booking updates":true,"Gallery delivery alerts":true,"Correction updates":true,"Payment receipts":true,
    "Automatic downloads":false,"Photo sharing":true,"Archive reminders":true,"Login alerts":true,
    "Promotional messages":false,"Product announcements":false
  });
  const [expanded, setExpanded] = useState("BOOKING & STUDIO");
  const toggle = (key:string) => setEnabled(v => ({...v,[key]:!v[key]}));
  const action = (name:string) => {
    if (name === "Storage subscription") Alert.alert(name,"Your storage plan details will appear here when subscription management is enabled.");
    else if (name === "Dignified Coins") Alert.alert(name,"Your Dignified Coins balance and activity will appear here.");
    else if (name === "Active sessions") Alert.alert(name,"Session management is not yet connected. You can sign out of this device below.");
    else if (name === "Blocked contacts") Alert.alert(name,"Your blocked contacts list will appear here.");
    else if (name === "Quiet hours") Alert.alert(name,"Quiet hours scheduling will be available in a future update.");
    else Alert.alert(name,"This setting will be connected to your account preferences in the next backend integration.");
  };
  const logout = () => Alert.alert("Log out","Are you sure you want to sign out of Dignified Media?",[
    {text:"Cancel",style:"cancel"},
    {text:"Log out",style:"destructive",onPress:()=>{ void getSupabaseClient().auth.signOut().then(({error})=>{if(error) Alert.alert("Unable to log out",error.message);}); }}
  ]);
  return <SafeAreaView style={s.page}>
    <View style={s.header}><Pressable onPress={onBack}><Text style={s.back}>‹  BACK</Text></Pressable><Text style={s.title}>Settings</Text><Text style={s.sub}>Your account, memories and preferences</Text></View>
    <ScrollView contentContainerStyle={s.body}>
      <View style={s.account}><View style={s.avatar}><Text style={s.avatarText}>DM</Text></View><View style={{flex:1}}><Text style={s.accountTitle}>Dignified Media</Text><Text style={s.muted}>Manage your studio experience</Text></View></View>
      {groups.map(group=><View key={group.title} style={s.group}><Pressable style={s.groupHead} onPress={()=>setExpanded(v=>v===group.title?"":group.title)}><Text style={s.groupTitle}>{group.title}</Text><Text style={s.chevron}>{expanded===group.title?"−":"＋"}</Text></Pressable>{expanded===group.title&&group.rows.map(([name,desc])=><View key={name} style={s.row}><Pressable style={{flex:1}} onPress={()=>action(name)}><Text style={s.rowTitle}>{name}</Text><Text style={s.muted}>{desc}</Text></Pressable>{Object.prototype.hasOwnProperty.call(enabled,name)?<Switch value={!!enabled[name]} onValueChange={()=>toggle(name)} trackColor={{false:"#D8DCE3",true:C.gold}} thumbColor={C.white}/>:<Pressable onPress={()=>action(name)}><Text style={s.chevron}>›</Text></Pressable>}</View>)}</View>)}
      <View style={s.group}><Text style={s.groupTitle}>SUPPORT & INFORMATION</Text>{["Help centre & FAQs","Contact studio support","Report a problem","Terms & conditions","Privacy policy","App version"].map(x=><Pressable key={x} style={s.linkRow} onPress={()=>action(x)}><Text style={s.rowTitle}>{x}</Text><Text style={s.chevron}>›</Text></Pressable>)}</View>
      <Pressable onPress={logout} style={s.logout}><Text style={s.logoutText}>Log out</Text></Pressable>
      <Text style={s.footer}>DIGNIFIED MEDIA STUDIOS · YOUR MOMENTS, BEAUTIFULLY KEPT</Text>
    </ScrollView>
  </SafeAreaView>;
}
const s=StyleSheet.create({
 page:{flex:1,backgroundColor:C.canvas},header:{paddingHorizontal:22,paddingTop:16,paddingBottom:18,borderBottomWidth:1,borderBottomColor:C.border},back:{fontSize:11,fontWeight:"800",letterSpacing:1.5,color:C.gold},title:{fontSize:30,fontWeight:"700",color:C.navy,marginTop:12},sub:{fontSize:13,color:C.muted,marginTop:4},body:{padding:18,paddingBottom:44},account:{backgroundColor:C.navy,borderRadius:16,padding:17,flexDirection:"row",alignItems:"center",marginBottom:18},avatar:{width:46,height:46,borderRadius:23,backgroundColor:C.gold,alignItems:"center",justifyContent:"center",marginRight:13},avatarText:{color:C.navy,fontWeight:"900"},accountTitle:{color:C.white,fontSize:15,fontWeight:"800"},muted:{color:C.muted,fontSize:11,lineHeight:16,marginTop:4},group:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:15,marginBottom:13,overflow:"hidden"},groupHead:{paddingHorizontal:16,paddingVertical:15,flexDirection:"row",justifyContent:"space-between",alignItems:"center",backgroundColor:"#FAFAF8"},groupTitle:{fontSize:10,fontWeight:"900",letterSpacing:1.4,color:C.gold},chevron:{fontSize:22,color:C.gold,paddingHorizontal:4},row:{paddingHorizontal:16,paddingVertical:13,borderTopWidth:1,borderTopColor:C.border,flexDirection:"row",alignItems:"center",gap:10},rowTitle:{fontSize:13,fontWeight:"700",color:C.navy},linkRow:{paddingHorizontal:16,paddingVertical:14,borderTopWidth:1,borderTopColor:C.border,flexDirection:"row",justifyContent:"space-between",alignItems:"center"},logout:{borderWidth:1,borderColor:"#E6CACA",borderRadius:12,padding:15,alignItems:"center",marginTop:6},logoutText:{color:"#A33B3B",fontWeight:"800"},footer:{textAlign:"center",fontSize:9,letterSpacing:1.1,color:C.muted,marginTop:24}
});
