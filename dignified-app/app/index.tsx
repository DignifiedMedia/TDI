import { useEffect, useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ActivityIndicator, SafeAreaView, Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "@dignified/shared/theme";
import { BrandLogo } from "../src/components/BrandLogo";
import { useAuth } from "../src/auth/AuthProvider";
import { AuthScreen } from "../src/screens/AuthScreen";
import { SettingsScreen } from "../src/screens/SettingsScreen";
import { HomeFeedScreen } from "../src/screens/HomeFeedScreen";
import { StudioExperienceScreen } from "../src/screens/StudioExperienceScreen";
import { parseNotificationDestination, type NotificationDestination } from "../src/notifications/navigation";

type Tab = "Home" | "Gallery" | "Chat" | "Profile";
const C = { ...theme.colors, navy: "#22283E", gold: "#F5C65C" };

function Home({ onBook, onSignIn }: { onBook: () => void; onSignIn: () => void }) { return <HomeFeedScreen onBook={onBook} onSignIn={onSignIn} />; }

function HomeIndex({ isAuthenticated, onRequireAuth, initialDestination, notificationEvent }: { isAuthenticated: boolean; onRequireAuth: () => void; initialDestination: NotificationDestination | null; notificationEvent: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("Home");
  const [booking, setBooking] = useState(false);
  const [settings, setSettings] = useState(false);
  useEffect(() => {
    if (!isAuthenticated) {
      setTab("Home");
      setBooking(false);
      setSettings(false);
    }
  }, [isAuthenticated]);
  useEffect(() => {
    if (!initialDestination || (!isAuthenticated && initialDestination !== "home")) return;
    setSettings(false);
    if (initialDestination === "booking") {
      setBooking(true);
      return;
    }
    setBooking(false);
    const destinationTab: Record<Exclude<NotificationDestination, "booking">, Tab> = {
      home: "Home",
      gallery: "Gallery",
      chat: "Chat",
      profile: "Profile"
    };
    setTab(destinationTab[initialDestination]);
  }, [initialDestination, notificationEvent, isAuthenticated]);
  const openBooking = () => { if (!isAuthenticated) { onRequireAuth(); return; } setBooking(true); };
  const openTab = (nextTab: Tab) => { if (!isAuthenticated && nextTab !== "Home") { onRequireAuth(); return; } setTab(nextTab); };
  const screen = settings
    ? <SettingsScreen onBack={() => setSettings(false)} onOpenNotifications={() => router.push("/notifications")} />
    : booking
      ? <StudioExperienceScreen mode="booking" onBack={() => setBooking(false)} />
      : tab === "Home"
        ? <Home onBook={openBooking} onSignIn={onRequireAuth} />
        : tab === "Gallery"
          ? <StudioExperienceScreen mode="gallery" />
          : tab === "Chat"
            ? <StudioExperienceScreen mode="chat" />
            : <StudioExperienceScreen mode="profile" onSettings={() => setSettings(true)} />;
  return <SafeAreaView style={s.page}>
    {!settings && (booking || tab !== "Home") && <View style={s.top}><BrandLogo size={38} /><View><Text style={s.brand}>DIGNIFIED</Text><Text style={s.topMeta}>MEDIA STUDIOS</Text></View></View>}
    <View style={s.screen}>{screen}</View>
    {!booking && !settings && <View style={s.nav}>{(["Home","Gallery","Chat","Profile"] as Tab[]).map((item) => <Pressable key={item} onPress={() => openTab(item)} style={s.navItem}>{item==="Home" ? <BrandLogo size={25} accessibilityLabel="Dignified Media home" /> : <Text style={[s.navIcon,tab===item&&s.navActive]}>{item==="Gallery"?"▧":item==="Chat"?"◌":"○"}</Text>}<Text style={[s.navText,tab===item&&s.navActive]}>{item}</Text></Pressable>)}</View>}
    {!booking && !settings && <Pressable onPress={openBooking} style={s.fab}><Text style={s.fabText}>＋  Book</Text></Pressable>}
  </SafeAreaView>;
}
const s=StyleSheet.create({
 page:{flex:1,backgroundColor:C.canvas},top:{height:58,paddingHorizontal:22,flexDirection:"row",alignItems:"center",gap:10,borderBottomWidth:1,borderBottomColor:C.border},brand:{fontSize:16,fontWeight:"900",letterSpacing:3,color:C.navy},topMeta:{fontSize:9,letterSpacing:2,color:C.muted,marginLeft:9,marginTop:4},screen:{flex:1},content:{padding:22,paddingBottom:110},empty:{flex:1,padding:22,paddingTop:28},eyebrow:{fontSize:10,fontWeight:"800",letterSpacing:2,color:C.gold},heading:{fontSize:32,lineHeight:39,fontWeight:"700",color:C.navy,marginTop:12},muted:{fontSize:13,lineHeight:20,color:C.muted,marginTop:8},hero:{backgroundColor:C.navy,borderRadius:22,padding:22,marginTop:26},goldLabel:{fontSize:10,fontWeight:"800",letterSpacing:1.6,color:C.gold},heroTitle:{fontSize:25,lineHeight:31,fontWeight:"700",color:C.white,marginTop:12},heroCopy:{fontSize:13,lineHeight:20,color:"#D9DFE8",marginTop:8},goldButton:{alignSelf:"flex-start",backgroundColor:C.gold,paddingHorizontal:17,paddingVertical:13,borderRadius:11,marginTop:19},goldButtonText:{color:C.navy,fontWeight:"800",fontSize:13},section:{fontSize:18,fontWeight:"700",color:C.navy,marginTop:28,marginBottom:12},feature:{flexDirection:"row",alignItems:"center",backgroundColor:C.white,borderRadius:14,padding:15,marginBottom:10,borderWidth:1,borderColor:C.border},featureIcon:{fontSize:23,color:C.gold,width:38},featureText:{flex:1},featureTitle:{fontSize:14,fontWeight:"700",color:C.navy},placeholder:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:17,padding:22,alignItems:"center",marginTop:26},placeholderIcon:{fontSize:34,color:C.gold,marginBottom:10},profileCard:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:17,padding:20,alignItems:"center",marginTop:24},avatar:{width:58,height:58,borderRadius:29,backgroundColor:C.navy,alignItems:"center",justifyContent:"center",marginBottom:12},avatarText:{fontSize:24,color:C.gold,fontWeight:"800"},profileRow:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:13,padding:17,marginTop:12,flexDirection:"row",justifyContent:"space-between",alignItems:"center"},nav:{height:72,backgroundColor:C.white,borderTopWidth:1,borderTopColor:C.border,flexDirection:"row",justifyContent:"space-around",alignItems:"center",paddingHorizontal:8},navItem:{alignItems:"center",justifyContent:"center",width:"23%"},navIcon:{fontSize:20,color:C.muted},navText:{fontSize:10,color:C.muted,marginTop:3},navActive:{color:C.navy,fontWeight:"800"},fab:{position:"absolute",bottom:84,alignSelf:"center",backgroundColor:C.gold,borderRadius:30,paddingHorizontal:23,paddingVertical:13,elevation:8,shadowColor:C.navy,shadowOpacity:.18,shadowRadius:12,shadowOffset:{width:0,height:5}},fabText:{fontSize:14,color:C.navy,fontWeight:"900"}
});

export default function Index() {
  const params = useLocalSearchParams();
  const initialDestination = parseNotificationDestination(params.destination);
  const notificationEvent = typeof params.notificationEvent === "string" ? params.notificationEvent : "";
  const { user, loading } = useAuth();
  const [authOpen, setAuthOpen] = useState(true);
  if (loading) return <SafeAreaView style={s.page}><View style={{flex:1,alignItems:"center",justifyContent:"center",gap:16}}><BrandLogo size={148} accessibilityLabel="Dignified Media loading" /><ActivityIndicator color={C.gold} size="large" /><Text style={{color:C.navy,fontSize:10,fontWeight:"900",letterSpacing:2}}>DIGNIFIED MEDIA</Text></View></SafeAreaView>;
  // Guests may browse the public studio feed, but private areas and actions open sign-in.
  if (!user && authOpen) return <AuthScreen onContinueAsGuest={() => setAuthOpen(false)} />;
  return <HomeIndex isAuthenticated={!!user} onRequireAuth={() => setAuthOpen(true)} initialDestination={initialDestination} notificationEvent={notificationEvent} />;
}
