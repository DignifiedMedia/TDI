import { useEffect, useState } from "react";
import { ActivityIndicator, Alert, Linking } from "react-native";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { SafeAreaView, ScrollView, Pressable, StyleSheet, Text, View } from "react-native";
import { theme } from "@dignified/shared/theme";

type Tab = "Home" | "Gallery" | "Chat" | "Profile";
const C = theme.colors;

function Home({ onBook }: { onBook: () => void }) {
  return <ScrollView contentContainerStyle={s.content}>
    <Text style={s.eyebrow}>DIGNIFIED MEDIA STUDIOS</Text>
    <Text style={s.heading}>Every moment,{"\n"}beautifully kept.</Text>
    <Text style={s.muted}>Your photography experience, all in one place.</Text>
    <View style={s.hero}>
      <Text style={s.goldLabel}>MAKE IT A MOMENT</Text>
      <Text style={s.heroTitle}>Let's plan your next shoot.</Text>
      <Text style={s.heroCopy}>Explore our sessions, choose a date and send your booking request.</Text>
      <Pressable onPress={onBook} style={s.goldButton}><Text style={s.goldButtonText}>Book a session  →</Text></Pressable>
    </View>
    <Text style={s.section}>Your experience</Text>
    <View style={s.feature}><Text style={s.featureIcon}>▧</Text><View style={s.featureText}><Text style={s.featureTitle}>Private photo galleries</Text><Text style={s.muted}>Your delivered memories, ready to view and share.</Text></View></View>
    <View style={s.feature}><Text style={s.featureIcon}>◷</Text><View style={s.featureText}><Text style={s.featureTitle}>Session progress</Text><Text style={s.muted}>Follow your booking from request to delivery.</Text></View></View>
    <View style={s.feature}><Text style={s.featureIcon}>✦</Text><View style={s.featureText}><Text style={s.featureTitle}>Dignified Coins</Text><Text style={s.muted}>Earn rewards on eligible completed sessions.</Text></View></View>
  </ScrollView>;
}
function Gallery() { return <View style={s.empty}><Text style={s.eyebrow}>YOUR MEMORIES</Text><Text style={s.heading}>Gallery</Text><Text style={s.muted}>Your delivered photographs will appear here when the studio publishes your private gallery.</Text><View style={s.placeholder}><Text style={s.placeholderIcon}>▧</Text><Text style={s.featureTitle}>No galleries yet</Text><Text style={s.muted}>After your shoot, your photos will be ready here.</Text></View></View>; }
function Chat() { return <View style={s.empty}><Text style={s.eyebrow}>WE'RE HERE TO HELP</Text><Text style={s.heading}>Chat with us</Text><Text style={s.muted}>Ask about packages, bookings or your gallery. A studio representative can join when needed.</Text><View style={s.placeholder}><Text style={s.placeholderIcon}>✧</Text><Text style={s.featureTitle}>Dignified Assistant</Text><Text style={s.muted}>Your support conversation will appear here.</Text></View></View>; }
function Profile() { return <View style={s.empty}><Text style={s.eyebrow}>YOUR ACCOUNT</Text><Text style={s.heading}>Profile</Text><View style={s.profileCard}><View style={s.avatar}><Text style={s.avatarText}>D</Text></View><Text style={s.featureTitle}>Your Dignified account</Text><Text style={s.muted}>Manage your contact details, preferences and account security.</Text></View><View style={s.profileRow}><Text style={s.featureTitle}>Dignified Coins</Text><Text style={s.goldLabel}>0 COINS</Text></View><View style={s.profileRow}><Text style={s.featureTitle}>Archive & storage</Text><Text style={s.muted}>Coming soon</Text></View></View>; }
type BookingRow = { id: string; starts_at: string; status: string; total_kobo: number; deposit_due_kobo: number | null };
type Checkout = { payment_id: string; reference: string; authorization_url: string; amount_kobo: number; currency: string };

function Booking({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadBookings() {
    setLoading(true); setError("");
    try {
      const client = getSupabaseClient();
      const { data: auth, error: authError } = await client.auth.getUser();
      if (authError || !auth.user) throw new Error("Sign in to view and pay for your bookings.");
      const { data, error: queryError } = await client.from("bookings")
        .select("id, starts_at, status, total_kobo, deposit_due_kobo")
        .eq("client_id", auth.user.id)
        .eq("brand", "studio")
        .in("status", ["requested", "confirmed"])
        .order("starts_at", { ascending: true });
      if (queryError) throw queryError;
      setRows((data ?? []) as BookingRow[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load bookings. Check your connection and app configuration.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void loadBookings(); }, []);

  async function startPayment(booking: BookingRow) {
    setBusy(booking.id); setError(""); setMessage("");
    try {
      const client = getSupabaseClient();
      const { data, error: invokeError } = await client.functions.invoke("paystack-payments", {
        body: { action: "initialize", booking_id: booking.id },
      });
      if (invokeError) throw invokeError;
      if (!data?.authorization_url || !data?.payment_id || !data?.reference) throw new Error(data?.error ?? "Checkout could not be started.");
      const next = data as Checkout;
      setCheckout(next);
      await Linking.openURL(next.authorization_url);
      setMessage("Paystack checkout opened. Complete payment there, then return here and tap Verify payment.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open Paystack checkout.");
    } finally { setBusy(null); }
  }

  async function verifyPayment() {
    if (!checkout) return;
    setBusy("verify"); setError(""); setMessage("Checking payment directly with Paystack…");
    try {
      const client = getSupabaseClient();
      const { data, error: invokeError } = await client.functions.invoke("paystack-payments", {
        body: { action: "verify", payment_id: checkout.payment_id, reference: checkout.reference },
      });
      if (invokeError) throw invokeError;
      if (data?.status !== "success") throw new Error(data?.error ?? "Payment is not confirmed yet. Wait a moment and retry.");
      setMessage("Payment verified. Your booking status has been updated.");
      setCheckout(null);
      await loadBookings();
    } catch (e) {
      setMessage("");
      setError(e instanceof Error ? e.message : "Payment verification failed. Please retry.");
    } finally { setBusy(null); }
  }

  return <ScrollView contentContainerStyle={s.bookingContent}>
    <Pressable onPress={onClose}><Text style={s.goldLabel}>← BACK</Text></Pressable>
    <Text style={s.heading}>Your bookings</Text>
    <Text style={s.muted}>Pay securely for a booking request. The amount is calculated and checked by the studio server.</Text>
    {loading ? <ActivityIndicator color={C.gold} style={{ marginTop: 28 }} /> : null}
    {!loading && rows.length === 0 ? <View style={s.placeholder}><Text style={s.featureTitle}>No payable bookings</Text><Text style={s.muted}>Your requested or confirmed studio bookings will appear here.</Text><Pressable onPress={() => void loadBookings()} style={s.goldButton}><Text style={s.goldButtonText}>Refresh</Text></Pressable></View> : null}
    {rows.map((item) => {
      const amount = item.deposit_due_kobo ?? item.total_kobo;
      return <View key={item.id} style={s.bookingCard}>
        <Text style={s.goldLabel}>{item.status.toUpperCase()}</Text>
        <Text style={s.featureTitle}>Studio booking · {new Date(item.starts_at).toLocaleDateString()}</Text>
        <Text style={s.muted}>Reference {item.id.slice(0, 8).toUpperCase()}</Text>
        <Text style={s.bookingAmount}>₦{(amount / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}</Text>
        <Pressable disabled={busy !== null || amount <= 0} onPress={() => void startPayment(item)} style={[s.goldButton, (busy !== null || amount <= 0) && { opacity: 0.55 }]}>
          {busy === item.id ? <ActivityIndicator color={C.navy} /> : <Text style={s.goldButtonText}>Continue to secure payment</Text>}
        </Pressable>
      </View>;
    })}
    {checkout ? <View style={s.checkoutCard}>
      <Text style={s.featureTitle}>Payment started</Text>
      <Text style={s.muted}>Reference: {checkout.reference}</Text>
      <Pressable disabled={busy !== null} onPress={() => void verifyPayment()} style={s.goldButton}>
        {busy === "verify" ? <ActivityIndicator color={C.navy} /> : <Text style={s.goldButtonText}>I've paid — verify payment</Text>}
      </Pressable>
    </View> : null}
    {message ? <Text style={s.successText}>{message}</Text> : null}
    {error ? <Text style={s.errorText}>{error}</Text> : null}
  </ScrollView>;
}

export default function Index() {
  const [tab, setTab] = useState<Tab>("Home");
  const [booking, setBooking] = useState(false);
  const screen = booking ? <Booking onClose={() => setBooking(false)} /> : tab === "Home" ? <Home onBook={() => setBooking(true)} /> : tab === "Gallery" ? <Gallery /> : tab === "Chat" ? <Chat /> : <Profile />;
  return <SafeAreaView style={s.page}>
    <View style={s.top}><Text style={s.brand}>DIGNIFIED</Text><Text style={s.topMeta}>MEDIA STUDIOS</Text></View>
    <View style={s.screen}>{screen}</View>
    {!booking && <View style={s.nav}>{(["Home","Gallery","Chat","Profile"] as Tab[]).map((item) => <Pressable key={item} onPress={() => setTab(item)} style={s.navItem}><Text style={[s.navIcon,tab===item&&s.navActive]}>{item==="Home"?"⌂":item==="Gallery"?"▧":item==="Chat"?"◌":"○"}</Text><Text style={[s.navText,tab===item&&s.navActive]}>{item}</Text></Pressable>)}</View>}
    {!booking && <Pressable onPress={() => setBooking(true)} style={s.fab}><Text style={s.fabText}>＋  Book</Text></Pressable>}
  </SafeAreaView>;
}
const s=StyleSheet.create({
 page:{flex:1,backgroundColor:C.canvas},bookingContent:{padding:22,paddingBottom:50},bookingCard:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:17,padding:18,marginTop:16},bookingAmount:{fontSize:22,fontWeight:"800",color:C.navy,marginTop:14},checkoutCard:{backgroundColor:C.navy,borderRadius:17,padding:18,marginTop:18},successText:{color:C.success,fontSize:13,lineHeight:20,marginTop:16},errorText:{color:C.danger,fontSize:13,lineHeight:20,marginTop:16},top:{height:58,paddingHorizontal:22,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:C.border},brand:{fontSize:16,fontWeight:"900",letterSpacing:3,color:C.navy},topMeta:{fontSize:9,letterSpacing:2,color:C.muted,marginLeft:9,marginTop:4},screen:{flex:1},content:{padding:22,paddingBottom:110},empty:{flex:1,padding:22,paddingTop:28},eyebrow:{fontSize:10,fontWeight:"800",letterSpacing:2,color:C.gold},heading:{fontSize:32,lineHeight:39,fontWeight:"700",color:C.navy,marginTop:12},muted:{fontSize:13,lineHeight:20,color:C.muted,marginTop:8},hero:{backgroundColor:C.navy,borderRadius:22,padding:22,marginTop:26},goldLabel:{fontSize:10,fontWeight:"800",letterSpacing:1.6,color:C.gold},heroTitle:{fontSize:25,lineHeight:31,fontWeight:"700",color:C.white,marginTop:12},heroCopy:{fontSize:13,lineHeight:20,color:"#D9DFE8",marginTop:8},goldButton:{alignSelf:"flex-start",backgroundColor:C.gold,paddingHorizontal:17,paddingVertical:13,borderRadius:11,marginTop:19},goldButtonText:{color:C.navy,fontWeight:"800",fontSize:13},section:{fontSize:18,fontWeight:"700",color:C.navy,marginTop:28,marginBottom:12},feature:{flexDirection:"row",alignItems:"center",backgroundColor:C.white,borderRadius:14,padding:15,marginBottom:10,borderWidth:1,borderColor:C.border},featureIcon:{fontSize:23,color:C.gold,width:38},featureText:{flex:1},featureTitle:{fontSize:14,fontWeight:"700",color:C.navy},placeholder:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:17,padding:22,alignItems:"center",marginTop:26},placeholderIcon:{fontSize:34,color:C.gold,marginBottom:10},profileCard:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:17,padding:20,alignItems:"center",marginTop:24},avatar:{width:58,height:58,borderRadius:29,backgroundColor:C.navy,alignItems:"center",justifyContent:"center",marginBottom:12},avatarText:{fontSize:24,color:C.gold,fontWeight:"800"},profileRow:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:13,padding:17,marginTop:12,flexDirection:"row",justifyContent:"space-between",alignItems:"center"},nav:{height:72,backgroundColor:C.white,borderTopWidth:1,borderTopColor:C.border,flexDirection:"row",justifyContent:"space-around",alignItems:"center",paddingHorizontal:8},navItem:{alignItems:"center",justifyContent:"center",width:"23%"},navIcon:{fontSize:20,color:C.muted},navText:{fontSize:10,color:C.muted,marginTop:3},navActive:{color:C.navy,fontWeight:"800"},fab:{position:"absolute",bottom:84,alignSelf:"center",backgroundColor:C.gold,borderRadius:30,paddingHorizontal:23,paddingVertical:13,elevation:8,shadowColor:C.navy,shadowOpacity:.18,shadowRadius:12,shadowOffset:{width:0,height:5}},fabText:{fontSize:14,color:C.navy,fontWeight:"900"}
});
