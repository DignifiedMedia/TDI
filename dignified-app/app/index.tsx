import { useState } from "react";
import { ActivityIndicator, Pressable, SafeAreaView, StyleSheet, Text, View } from "react-native";
import { theme } from "@dignified/shared/theme";
import { useAuth } from "../src/auth/AuthProvider";
import { AuthScreen } from "../src/screens/AuthScreen";
import { SettingsScreen } from "../src/screens/SettingsScreen";
import { HomeFeedScreen } from "../src/screens/HomeFeedScreen";
import { StudioExperienceScreen } from "../src/screens/StudioExperienceScreen";

type Tab = "Home" | "Gallery" | "Chat" | "Profile";
const C = theme.colors;

function Home({ onBook }: { onBook: () => void }) { return <HomeFeedScreen onBook={onBook} />; }
function HomeIndex() {
  const [tab, setTab] = useState<Tab>("Home");
  const [booking, setBooking] = useState(false);
  const [settings, setSettings] = useState(false);
  const screen = settings
    ? <SettingsScreen onBack={() => setSettings(false)} />
    : booking
      ? <StudioExperienceScreen mode="booking" onBack={() => setBooking(false)} />
      : tab === "Home"
        ? <Home onBook={() => setBooking(true)} />
        : tab === "Gallery"
          ? <StudioExperienceScreen mode="gallery" />
          : tab === "Chat"
            ? <StudioExperienceScreen mode="chat" />
            : <StudioExperienceScreen mode="profile" onSettings={() => setSettings(true)} />;
  return <SafeAreaView style={s.page}>
    {!settings && (booking || tab !== "Home") && <View style={s.top}><Text style={s.brand}>DIGNIFIED</Text><Text style={s.topMeta}>MEDIA STUDIOS</Text></View>}
    <View style={s.screen}>{screen}</View>
    {!booking && !settings && <View style={s.nav}>{(["Home","Gallery","Chat","Profile"] as Tab[]).map(item =>
      <Pressable key={item} onPress={() => setTab(item)} style={s.navItem}>
        <Text style={[s.navIcon,tab===item&&s.navActive]}>{item==="Home"?"⌂":item==="Gallery"?"▧":item==="Chat"?"◌":"○"}</Text>
        <Text style={[s.navText,tab===item&&s.navActive]}>{item}</Text>
      </Pressable>)}</View>}
    {!booking && !settings && <Pressable onPress={() => setBooking(true)} style={s.fab}><Text style={s.fabText}>＋  Book</Text></Pressable>}
  </SafeAreaView>;
}
const s = StyleSheet.create({
 page:{flex:1,backgroundColor:C.canvas},top:{height:58,paddingHorizontal:22,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:C.border},
 brand:{fontSize:16,fontWeight:"900",letterSpacing:3,color:C.navy},topMeta:{fontSize:9,letterSpacing:2,color:C.muted,marginLeft:9,marginTop:4},
 screen:{flex:1},loading:{flex:1,alignItems:"center",justifyContent:"center"},nav:{height:72,backgroundColor:C.white,borderTopWidth:1,borderTopColor:C.border,flexDirection:"row",justifyContent:"space-around",alignItems:"center",paddingHorizontal:8},
 navItem:{alignItems:"center",justifyContent:"center",width:"23%"},navIcon:{fontSize:20,color:C.muted},navText:{fontSize:10,color:C.muted,marginTop:3},
 navActive:{color:C.navy,fontWeight:"800"},fab:{position:"absolute",bottom:84,alignSelf:"center",backgroundColor:C.gold,borderRadius:30,paddingHorizontal:23,paddingVertical:13,elevation:8,shadowColor:C.navy,shadowOpacity:.18,shadowRadius:12,shadowOffset:{width:0,height:5}},
 fabText:{fontSize:14,color:C.navy,fontWeight:"900"}
});

export default function Index() {
  const { user, loading } = useAuth();
  const [guestMode, setGuestMode] = useState(false);
  if (loading) return <SafeAreaView style={s.page}><View style={s.loading}><ActivityIndicator color={C.gold} size="large" /></View></SafeAreaView>;
  if (!user && !guestMode) return <AuthScreen onSkip={() => setGuestMode(true)} />;
  return <HomeIndex />;
}
