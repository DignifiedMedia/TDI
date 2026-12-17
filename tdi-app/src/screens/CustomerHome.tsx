import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, ActivityIndicator, Animated, Easing, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { getSupabaseClient } from "../../vendor/shared/supabase/client";
import { useAuth } from "../auth/AuthProvider";
import { AppUpdatePanel } from "../components/AppUpdatePanel";

type SessionCategory = { id: string; name: string; description: string | null; price_kobo: number; deposit_kobo: number; duration_minutes: number };
type Booking = { id: string; starts_at: string; status: string; category_id: string | null };

export function CustomerHome({ guestMode = false, onExitGuest }: { guestMode?: boolean; onExitGuest?: () => void }) {
  const { user } = useAuth();
  const [categories, setCategories] = useState<SessionCategory[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [selected, setSelected] = useState<SessionCategory | null>(null);
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [showBooking, setShowBooking] = useState(false);
  const entrance = useRef(new Animated.Value(0)).current;
  const bookingReveal = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(entrance, { toValue: 1, duration: 720, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [entrance]);

  useEffect(() => {
    Animated.spring(bookingReveal, { toValue: showBooking ? 1 : 0, damping: 18, stiffness: 150, mass: 0.8, useNativeDriver: true }).start();
  }, [bookingReveal, showBooking]);

  const load = useCallback(async () => {
    if (!user && !guestMode) return;
    setLoading(true);
    try {
      const supabase = getSupabaseClient();
      const categoryResult = await supabase.from("session_categories").select("id,name,description,price_kobo,deposit_kobo,duration_minutes").eq("brand", "studio").eq("is_active", true).order("name");
      if (categoryResult.error) Alert.alert("Could not load shoot packages", categoryResult.error.message);
      else setCategories(categoryResult.data ?? []);
      if (user) {
        const bookingResult = await supabase.from("bookings").select("id,starts_at,status,category_id").eq("client_id", user.id).eq("brand", "studio").order("starts_at", { ascending: false });
        if (bookingResult.error) Alert.alert("Could not load bookings", bookingResult.error.message);
        else setBookings(bookingResult.data ?? []);
      } else {
        setBookings([]);
      }
    } catch (error) {
      Alert.alert("Connection problem", error instanceof Error ? error.message : "Please check your internet connection and try again.");
    } finally {
      setLoading(false);
    }
  }, [user, guestMode]);

  useEffect(() => { load(); }, [load]);

  async function requestBooking() {
    if (guestMode) { Alert.alert("Sign in to book", "Create an account or sign in to request a photography session."); return; }
    if (!user || !selected) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      return Alert.alert("Check your date and time", "Use YYYY-MM-DD for the date and 24-hour HH:MM for the time.");
    }
    const [year, month, day] = date.split("-").map(Number);
    const [hour, minute] = time.split(":").map(Number);
    const start = new Date(year, month - 1, day, hour, minute, 0, 0);
    if (start.getFullYear() !== year || start.getMonth() !== month - 1 || start.getDate() !== day || start.getHours() !== hour || start.getMinutes() !== minute) {
      return Alert.alert("Invalid date or time", "Enter a real calendar date and a valid 24-hour time.");
    }
    if (Number.isNaN(start.getTime()) || start.getTime() < Date.now()) {
      return Alert.alert("Choose a future time", "Your shoot date and time must be in the future.");
    }
    const end = new Date(start.getTime() + selected.duration_minutes * 60_000);
    setSaving(true);
    try {
      const { error } = await getSupabaseClient().from("bookings").insert({
        client_id: user.id, brand: "studio", category_id: selected.id,
        starts_at: start.toISOString(), ends_at: end.toISOString(),
        total_kobo: selected.price_kobo, deposit_due_kobo: selected.deposit_kobo,
        status: "requested"
      });
      if (error) throw error;
      Alert.alert("Booking request sent", "The studio will review your requested session and confirm availability.");
      setShowBooking(false); setSelected(null); setDate(""); setTime("");
      await load();
    } catch (e) { Alert.alert("Booking could not be submitted", e instanceof Error ? e.message : "Please try again."); }
    finally { setSaving(false); }
  }

  async function signOut() { if (guestMode) { onExitGuest?.(); return; } await getSupabaseClient().auth.signOut(); }
  const displayName = guestMode ? "Guest" : user?.user_metadata?.display_name || user?.user_metadata?.full_name || user?.email?.split("@")[0] || "there";
  const money = (kobo: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(kobo / 100);

  return <SafeAreaView style={s.page}><View style={s.header}><Text style={s.brand}>DIGNIFIED MEDIA</Text><Pressable onPress={signOut}><Text style={s.logout}>{guestMode ? "Exit guest" : "Sign out"}</Text></Pressable></View>
    <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}><Animated.View style={{ opacity: entrance, transform: [{ translateY: entrance.interpolate({ inputRange: [0, 1], outputRange: [22, 0] }) }] }}>
      <Text style={s.welcome}>Hello, {displayName}</Text>{guestMode && <Text style={s.note}>You are browsing as a guest. Sign in is required to submit bookings.</Text>}<Text style={s.subtitle}>Your next great photograph starts here.</Text>
      <AppUpdatePanel />
      <View style={s.hero}><Text style={s.kicker}>PHOTOGRAPHY, MADE PERSONAL</Text><Text style={s.heroTitle}>Let's plan your shoot.</Text><Text style={s.heroCopy}>Choose your session, request a time, and let our team take care of the rest.</Text><Pressable style={s.heroButton} onPress={() => setShowBooking(true)}><Text style={s.heroButtonText}>Book a shoot</Text></Pressable></View>
      {showBooking && <Animated.View style={[s.panel, { opacity: bookingReveal, transform: [{ translateY: bookingReveal.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]} ><View style={s.panelHead}><Text style={s.section}>Request a shoot</Text><Pressable onPress={() => setShowBooking(false)}><Text style={s.close}>Close</Text></Pressable></View>
        <Text style={s.fieldLabel}>Choose a package</Text>
        {loading ? <ActivityIndicator color="#B38A48"/> : categories.length === 0 ? <Text style={s.emptyCopy}>No shoot packages are published yet. Please check back soon.</Text> : categories.map(item => <Pressable key={item.id} onPress={() => setSelected(item)} style={[s.package, selected?.id === item.id && s.packageSelected]}><View style={s.packageTop}><Text style={s.packageName}>{item.name}</Text><Text style={s.packagePrice}>{money(item.price_kobo)}</Text></View><Text style={s.packageDescription}>{item.description || "A photography session curated by our studio."}</Text><Text style={s.duration}>{item.duration_minutes} minutes</Text></Pressable>)}
        <Text style={s.fieldLabel}>Preferred date (YYYY-MM-DD)</Text><TextInput value={date} onChangeText={setDate} placeholder="2027-01-20" style={s.input}/>
        <Text style={s.fieldLabel}>Preferred time (24-hour HH:MM)</Text><TextInput value={time} onChangeText={setTime} placeholder="10:30" style={s.input}/>
        <Text style={s.note}>This sends a request to the studio. Your session is not confirmed until the team approves it.</Text>
        <Pressable disabled={saving || !selected} onPress={requestBooking} style={[s.submit,(!selected||saving)&&s.disabled]}>{saving?<ActivityIndicator color="#FFF"/>:<Text style={s.submitText}>Send booking request</Text>}</Pressable>
      </Animated.View>}
      <View style={s.sectionRow}><Text style={s.section}>Your bookings</Text><Pressable onPress={load}><Text style={s.refresh}>Refresh</Text></Pressable></View>
      {loading ? <ActivityIndicator color="#B38A48"/> : bookings.length === 0 ? <View style={s.empty}><Text style={s.emptyTitle}>No bookings yet</Text><Text style={s.emptyCopy}>Your requested and confirmed sessions will appear here.</Text></View> : bookings.map(item => <View key={item.id} style={s.booking}><Text style={s.bookingDate}>{new Date(item.starts_at).toLocaleString()}</Text><Text style={s.bookingStatus}>{item.status.replace("_"," ").toUpperCase()}</Text></View>)}
    </Animated.View></ScrollView></SafeAreaView>;
}
const s=StyleSheet.create({
 page:{flex:1,backgroundColor:"#F7F7F5"},header:{height:62,paddingHorizontal:24,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},brand:{fontSize:18,fontWeight:"900",letterSpacing:2,color:"#17243D"},logout:{color:"#9B743A",fontWeight:"700"},body:{padding:24,paddingBottom:50},welcome:{fontSize:27,fontWeight:"700",color:"#17243D"},subtitle:{fontSize:14,color:"#777E89",marginTop:7},hero:{backgroundColor:"#17243D",borderRadius:20,padding:22,marginTop:28,shadowColor:"#17243D",shadowOpacity:0.16,shadowRadius:18,shadowOffset:{width:0,height:10},elevation:5},kicker:{fontSize:10,letterSpacing:1.5,color:"#D9B979",fontWeight:"700"},heroTitle:{fontSize:25,color:"#FFF",fontWeight:"700",marginTop:14},heroCopy:{fontSize:14,color:"#D4D9E2",lineHeight:22,marginTop:8},heroButton:{backgroundColor:"#D1AE70",borderRadius:10,alignSelf:"flex-start",paddingHorizontal:16,paddingVertical:13,marginTop:20},heroButtonText:{color:"#17243D",fontWeight:"800"},sectionRow:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:30,marginBottom:14},section:{fontSize:19,fontWeight:"700",color:"#17243D"},refresh:{color:"#9B743A",fontWeight:"700"},empty:{padding:20,borderWidth:1,borderColor:"#E2E4E7",borderRadius:14,backgroundColor:"#FFF"},emptyTitle:{fontSize:15,fontWeight:"700",color:"#17243D"},emptyCopy:{fontSize:13,color:"#7C828D",marginTop:6,lineHeight:19},panel:{backgroundColor:"#FFF",borderWidth:1,borderColor:"#E2E4E7",borderRadius:16,padding:17,marginTop:20},panelHead:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:16},close:{color:"#9B743A",fontWeight:"700"},fieldLabel:{fontSize:13,fontWeight:"700",color:"#30394A",marginTop:12,marginBottom:8},package:{borderWidth:1,borderColor:"#E3E5E8",borderRadius:12,padding:13,marginBottom:9},packageSelected:{borderColor:"#B38A48",backgroundColor:"#FBF8F1"},packageTop:{flexDirection:"row",justifyContent:"space-between",gap:8},packageName:{fontSize:14,fontWeight:"700",color:"#17243D",flex:1},packagePrice:{fontSize:13,fontWeight:"700",color:"#9B743A"},packageDescription:{fontSize:12,color:"#737985",marginTop:6},duration:{fontSize:11,color:"#9297A0",marginTop:6},input:{height:48,borderWidth:1,borderColor:"#E0E2E5",borderRadius:10,paddingHorizontal:12,backgroundColor:"#FFF",fontSize:14,color:"#17243D"},note:{fontSize:11,lineHeight:17,color:"#7D838D",marginTop:14},submit:{height:50,borderRadius:10,backgroundColor:"#17243D",alignItems:"center",justifyContent:"center",marginTop:15},submitText:{color:"#FFF",fontWeight:"700"},disabled:{opacity:.5},booking:{padding:16,borderWidth:1,borderColor:"#E2E4E7",borderRadius:12,backgroundColor:"#FFF",marginBottom:10},bookingDate:{fontSize:14,fontWeight:"700",color:"#17243D"},bookingStatus:{fontSize:10,color:"#9B743A",fontWeight:"800",letterSpacing:1,marginTop:8}
});
