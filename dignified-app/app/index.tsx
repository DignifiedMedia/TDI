import { useEffect, useState } from "react";
import { ActivityIndicator, Linking } from "react-native";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { SafeAreaView, ScrollView, Pressable, StyleSheet, Text, View, TextInput, KeyboardAvoidingView, Platform, Image } from "react-native";
import { theme } from "@dignified/shared/theme";

type Tab = "Home" | "Gallery" | "Chat" | "Profile";
const C = theme.colors;

type SessionCategory = { id: string; name: string; description: string | null; price_kobo: number; duration_minutes: number };
function Home({ onBook }: { onBook: () => void }) {
  const [services, setServices] = useState<SessionCategory[]>([]);
  const [loadingServices, setLoadingServices] = useState(true);
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data, error } = await getSupabaseClient().from("session_categories").select("id,name,description,price_kobo,duration_minutes").eq("brand", "studio").eq("is_active", true).order("name");
        if (error) throw error;
        if (active) setServices((data ?? []) as SessionCategory[]);
      } catch { if (active) setServices([]); }
      finally { if (active) setLoadingServices(false); }
    })();
    return () => { active = false; };
  }, []);
  return <ScrollView contentContainerStyle={s.content}>
    <Text style={s.eyebrow}>DIGNIFIED MEDIA STUDIOS</Text>
    <Text style={s.heading}>Your moments.{"\\n"}Our craft.</Text>
    <Text style={s.muted}>Discover our photography, explore services and book your next unforgettable session.</Text>
    <View style={s.hero}><Text style={s.goldLabel}>THE DIGNIFIED EXPERIENCE</Text><Text style={s.heroTitle}>Stories worth keeping.</Text><Text style={s.heroCopy}>From portraits to celebrations, let us turn your moments into timeless photographs.</Text><Pressable onPress={onBook} style={s.goldButton}><Text style={s.goldButtonText}>Book a photoshoot  →</Text></Pressable></View>
    <View style={s.sectionHead}><Text style={s.section}>Explore our services</Text><Pressable onPress={onBook}><Text style={s.link}>See all</Text></Pressable></View>
    {loadingServices ? <ActivityIndicator color={C.gold} style={{marginVertical:18}}/> : services.length ? services.map(item => <Pressable key={item.id} onPress={onBook} style={s.serviceCard}><View style={s.serviceMark}><Text style={s.serviceMarkText}>✦</Text></View><View style={{flex:1}}><Text style={s.featureTitle}>{item.name}</Text><Text style={s.muted}>{item.description || "A memorable experience, professionally captured."}</Text><Text style={s.serviceMeta}>{item.duration_minutes} MINUTES · FROM ₦{(item.price_kobo/100).toLocaleString("en-NG")}</Text></View><Text style={s.link}>Book</Text></Pressable>) : <View style={s.placeholder}><Text style={s.featureTitle}>Photography sessions</Text><Text style={s.muted}>Our available packages will appear here as soon as the studio publishes them.</Text><Pressable onPress={onBook} style={s.goldButton}><Text style={s.goldButtonText}>Make an enquiry</Text></Pressable></View>}
    <View style={s.sectionHead}><Text style={s.section}>Featured stories</Text><Text style={s.goldLabel}>STUDIO PICKS</Text></View>
    <View style={s.showcaseCard}><Text style={s.showcaseIcon}>▧</Text><Text style={s.featureTitle}>A gallery of beautiful moments</Text><Text style={s.muted}>Admin-approved photography and campaigns will be featured here. Customer delivery galleries remain private.</Text></View>
    <Text style={s.section}>What clients say</Text><View style={s.reviewCard}><Text style={s.reviewStars}>★★★★★</Text><Text style={s.featureTitle}>Real client reviews</Text><Text style={s.muted}>Verified customer ratings and approved testimonials will appear here.</Text></View>
    <Text style={s.section}>Your Dignified account</Text>
    <View style={s.feature}><Text style={s.featureIcon}>◷</Text><View style={s.featureText}><Text style={s.featureTitle}>Track your booking</Text><Text style={s.muted}>Follow your session from request to photo delivery.</Text></View></View>
    <View style={s.feature}><Text style={s.featureIcon}>▧</Text><View style={s.featureText}><Text style={s.featureTitle}>Private photo galleries</Text><Text style={s.muted}>View and download photographs delivered securely to you.</Text></View></View>
    <View style={s.feature}><Text style={s.featureIcon}>✦</Text><View style={s.featureText}><Text style={s.featureTitle}>Dignified Coins</Text><Text style={s.muted}>Earn rewards on eligible completed sessions.</Text></View></View>
    <Pressable onPress={onBook} style={[s.goldButton,{alignSelf:"stretch",alignItems:"center",marginTop:24}]}><Text style={s.goldButtonText}>Ready to create memories? · Book now</Text></Pressable>
  </ScrollView>;
}
type GalleryPhoto = {id:string;storage_path:string;preview_path:string|null};
type CustomerGallery = {id:string;title:string;delivered_at:string|null;photos:GalleryPhoto[]};
function Gallery() {
 const [galleries,setGalleries]=useState<CustomerGallery[]>([]); const [photoUrls,setPhotoUrls]=useState<Record<string,string>>({}); const [favourites,setFavourites]=useState<string[]>([]); const [loading,setLoading]=useState(true); const [revision,setRevision]=useState(""); const [activeGallery,setActiveGallery]=useState<string|null>(null); const [error,setError]=useState(""); const [notice,setNotice]=useState("");
 useEffect(()=>{let alive=true;(async()=>{try{const client=getSupabaseClient();const {data:auth,error:ae}=await client.auth.getUser();if(ae||!auth.user)throw new Error("Sign in to view your private galleries.");const {data,error:ge}=await client.from("galleries").select("id,title,delivered_at,photos(id,storage_path,preview_path)").eq("client_id",auth.user.id).order("delivered_at",{ascending:false});if(error)throw error;const rows=(data??[]) as unknown as CustomerGallery[];if(alive){setGalleries(rows);if(rows.length)setActiveGallery(rows[0].id);}const signed:Record<string,string>={};for(const gallery of rows){for(const photo of gallery.photos??[]){const {data:urlData}=await client.storage.from("studio-galleries").createSignedUrl(photo.preview_path||photo.storage_path,300);if(urlData?.signedUrl)signed[photo.id]=urlData.signedUrl;}}if(alive)setPhotoUrls(signed);const {data:sel,error:se}=await client.from("studio_photo_selections").select("photo_id").eq("client_id",auth.user.id).eq("is_favourite",true);if(se)throw se;if(alive)setFavourites((sel??[]).map(x=>x.photo_id));}catch(e){if(alive)setError(e instanceof Error?e.message:"Gallery could not be loaded.");}finally{if(alive)setLoading(false);}})();return()=>{alive=false;};},[]);
 async function toggleFavourite(photoId:string,galleryId:string){setError("");const client=getSupabaseClient();if(favourites.includes(photoId)){const {error}=await client.from("studio_photo_selections").delete().eq("photo_id",photoId);if(error){setError(error.message);return;}setFavourites(v=>v.filter(x=>x!==photoId));}else{const {data:auth}=await client.auth.getUser();if(!auth.user)return;const {error}=await client.from("studio_photo_selections").insert({photo_id:photoId,gallery_id:galleryId,client_id:auth.user.id,is_favourite:true});if(error){setError(error.message);return;}setFavourites(v=>[...v,photoId]);}}
 async function submitRevision(){if(!activeGallery||!revision.trim())return;const {data:auth}=await getSupabaseClient().auth.getUser();if(!auth.user){setError("Sign in to submit a correction request.");return;}const {error}=await getSupabaseClient().from("studio_revision_requests").insert({gallery_id:activeGallery,client_id:auth.user.id,request_text:revision.trim(),revision_round:1});if(error){setError(error.message);return;}setRevision("");setNotice("Your correction request has been sent to the editing team.");}
 return <ScrollView contentContainerStyle={s.content}><Text style={s.eyebrow}>YOUR MEMORIES</Text><Text style={s.heading}>Private gallery</Text><Text style={s.muted}>Your delivered photographs are private. Mark favourites and send correction requests to the studio.</Text>{loading?<ActivityIndicator color={C.gold} style={{marginTop:24}}/>:galleries.length===0?<View style={s.placeholder}><Text style={s.placeholderIcon}>▧</Text><Text style={s.featureTitle}>No galleries yet</Text><Text style={s.muted}>After your shoot, your photos will appear here.</Text></View>:galleries.map(g=><View key={g.id} style={s.galleryCard}><Text style={s.featureTitle}>{g.title}</Text><Text style={s.muted}>{g.delivered_at?"Delivered "+new Date(g.delivered_at).toLocaleDateString():"Preparing your gallery"}</Text><View style={s.galleryGrid}>{g.photos.map(photo=><View key={photo.id} style={s.galleryPhoto}><View style={s.galleryPhotoFrame}>{photoUrls[photo.id]?<Image source={{uri:photoUrls[photo.id]}} style={{width:"100%",height:130,borderRadius:8}} resizeMode="cover"/>:<Text style={s.muted}>Preview unavailable</Text>}</View><Pressable onPress={()=>void toggleFavourite(photo.id,g.id)}><Text style={s.link}>{favourites.includes(photo.id)?"★ Favourite":"☆ Mark favourite"}</Text></Pressable></View>)}</View><Text style={[s.featureTitle,{marginTop:18}]}>Request a correction</Text><TextInput value={activeGallery===g.id?revision:""} onFocus={()=>setActiveGallery(g.id)} onChangeText={setRevision} placeholder="Describe the edit or correction you would like…" multiline maxLength={3000} style={s.revisionInput}/><Pressable onPress={()=>{setActiveGallery(g.id);void submitRevision();}} style={s.goldButton}><Text style={s.goldButtonText}>Send correction request</Text></Pressable></View>)}{notice?<Text style={s.successText}>{notice}</Text>:null}{error?<Text style={s.errorText}>{error}</Text>:null}</ScrollView>;
}
type ChatMessage = { id: string; conversation_id: string; sender_id: string | null; body: string | null; created_at: string };
type ChatBooking = {id:string;starts_at:string;status:string};
function Chat() {
  const [userId, setUserId] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("open");
  const [bookings, setBookings] = useState<ChatBooking[]>([]);
  useEffect(() => {
    let alive = true;
    const client = getSupabaseClient();
    let channel: ReturnType<typeof client.channel> | null = null;
    (async () => {
      try {
        const { data: auth, error: authError } = await client.auth.getUser();
        if (authError || !auth.user) throw new Error("Please sign in to chat with the studio.");
        if (!alive) return;
        setUserId(auth.user.id);
        const {data: bookingRows} = await client.from("bookings").select("id,starts_at,status").eq("client_id",auth.user.id).eq("brand","studio").in("status",["requested","confirmed","shot","editing","ready"]).order("starts_at",{ascending:false}).limit(10);
        if(alive) setBookings((bookingRows??[]) as ChatBooking[]);
        const { data: found, error: findError } = await client.from("conversations").select("id,status").eq("client_id", auth.user.id).eq("brand", "studio").order("last_message_at", { ascending: false }).limit(1).maybeSingle();
        if (findError) throw findError;
        let id = found?.id as string | undefined;
        if (!id) {
          const { data: created, error: createError } = await client.from("conversations").insert({ client_id: auth.user.id, brand: "studio", subject: "Studio enquiry" }).select("id,status").single();
          if (createError) throw createError;
          id = created.id;
        }
        if (!alive) return;
        if (!id) throw new Error("Could not create a studio conversation.");
        setConversationId(id); setStatus(found?.status ?? "open");
        const { data, error: messageError } = await client.from("messages").select("id,conversation_id,sender_id,body,created_at").eq("conversation_id", id).order("created_at", { ascending: true });
        if (messageError) throw messageError;
        if (alive) setMessages((data ?? []) as ChatMessage[]);
        channel = client.channel("studio-chat-" + id).on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: "conversation_id=eq." + id }, payload => {
          const incoming = payload.new as ChatMessage;
          setMessages(current => current.some(item => item.id === incoming.id) ? current : [...current, incoming]);
        }).on("postgres_changes", { event: "UPDATE", schema: "public", table: "conversations", filter: "id=eq." + id }, payload => setStatus((payload.new as {status:string}).status)).subscribe();
      } catch (e) { if (alive) setError(e instanceof Error ? e.message : "Chat could not be loaded."); }
      finally { if (alive) setLoading(false); }
    })();
    return () => { alive = false; if (channel) void client.removeChannel(channel); };
  }, []);
  async function sendMessage() {
    const body = draft.trim(); if (!body || !conversationId || !userId || sending) return;
    setSending(true); setError("");
    try {
      const { data, error: sendError } = await getSupabaseClient().from("messages").insert({ conversation_id: conversationId, sender_id: userId, body }).select("id,conversation_id,sender_id,body,created_at").single();
      if (sendError) throw sendError;
      setMessages(current => current.some(item => item.id === data.id) ? current : [...current, data as ChatMessage]); setDraft("");
    } catch (e) { setError(e instanceof Error ? e.message : "Message could not be sent."); } finally { setSending(false); }
  }
  return <KeyboardAvoidingView style={{flex:1}} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <View style={s.chatHeader}><View><Text style={s.eyebrow}>DIGNIFIED STUDIO SUPPORT</Text><Text style={s.featureTitle}>Chat with our team</Text></View><Text style={s.chatStatus}>{status.replace("_"," ").toUpperCase()}</Text></View>
    {bookings.length>0 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{paddingHorizontal:16,paddingVertical:10,gap:8}}>{bookings.map(b=><Pressable key={b.id} onPress={async()=>{const {error:e}=await getSupabaseClient().from("conversations").update({booking_id:b.id,subject:"Booking · "+new Date(b.starts_at).toLocaleDateString()}).eq("id",conversationId);if(e)setError(e.message);else setError("");}} style={{padding:9,borderRadius:10,borderWidth:1,borderColor:C.border,backgroundColor:C.white}}><Text style={{fontSize:11,color:C.navy,fontWeight:"700"}}>Link booking · {new Date(b.starts_at).toLocaleDateString()}</Text><Text style={{fontSize:9,color:C.muted}}>{b.status.toUpperCase()}</Text></Pressable>)}</ScrollView> : null}
    <ScrollView style={{flex:1}} contentContainerStyle={s.chatMessages}><Text style={s.muted}>Ask about packages, bookings, payments, photo selection or delivery. A studio team member can reply here.</Text>
      {loading ? <ActivityIndicator color={C.gold} style={{marginTop:24}}/> : messages.length === 0 ? <View style={s.placeholder}><Text style={s.placeholderIcon}>✧</Text><Text style={s.featureTitle}>Start a conversation</Text><Text style={s.muted}>Send us a message and our team will get back to you.</Text></View> : messages.map(item => { const mine = item.sender_id === userId; return <View key={item.id} style={[s.chatBubble,mine ? s.chatMine : s.chatTheirs]}><Text style={[s.chatBody,mine && {color:C.white}]}>{item.body || "Attachment"}</Text><Text style={[s.chatTime,mine && {color:"#E7DFC9"}]}>{new Date(item.created_at).toLocaleString()}</Text></View>; })}
      {error ? <Text style={s.errorText}>{error}</Text> : null}
    </ScrollView>
    <View style={s.chatComposer}><TextInput value={draft} onChangeText={setDraft} placeholder="Write your message…" placeholderTextColor={C.muted} multiline maxLength={3000} style={s.chatInput}/><Pressable disabled={!draft.trim() || sending || !conversationId} onPress={() => void sendMessage()} style={[s.chatSend,(!draft.trim() || sending || !conversationId)&&{opacity:.45}]}><Text style={s.chatSendText}>{sending ? "…" : "Send"}</Text></Pressable></View>
  </KeyboardAvoidingView>;
}
function Profile() { return <View style={s.empty}><Text style={s.eyebrow}>YOUR ACCOUNT</Text><Text style={s.heading}>Profile</Text><View style={s.profileCard}><View style={s.avatar}><Text style={s.avatarText}>D</Text></View><Text style={s.featureTitle}>Your Dignified account</Text><Text style={s.muted}>Manage your contact details, preferences and account security.</Text></View><View style={s.profileRow}><Text style={s.featureTitle}>Dignified Coins</Text><Text style={s.goldLabel}>0 COINS</Text></View><View style={s.profileRow}><Text style={s.featureTitle}>Archive & storage</Text><Text style={s.muted}>Coming soon</Text></View></View>; }
type BookingRow = { id: string; starts_at: string; status: string; total_kobo: number; deposit_due_kobo: number | null };
type RescheduleRequest = { id:string; booking_id:string; requested_starts_at:string; status:string; customer_note:string|null };
type Checkout = { payment_id: string; reference: string; authorization_url: string; amount_kobo: number; currency: string };

function Booking({ onClose }: { onClose: () => void }) {
  const [rows, setRows] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<Checkout | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [rescheduleTimes,setRescheduleTimes] = useState<Record<string,string>>({});
  const [rescheduleNotes,setRescheduleNotes] = useState<Record<string,string>>({});
  const [rescheduleRequests,setRescheduleRequests] = useState<RescheduleRequest[]>([]);
  const [rescheduleBusy,setRescheduleBusy] = useState<string|null>(null);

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
      const bookingRows=(data ?? []) as BookingRow[];
      setRows(bookingRows);
      const {data:requests,error:requestError}=await client.from("studio_reschedule_requests").select("id,booking_id,requested_starts_at,status,customer_note").in("booking_id",bookingRows.map(row=>row.id).length?bookingRows.map(row=>row.id):["00000000-0000-0000-0000-000000000000"]).order("created_at",{ascending:false});
      if(requestError) throw requestError;
      setRescheduleRequests((requests??[]) as RescheduleRequest[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load bookings. Check your connection and app configuration.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void loadBookings(); }, []);

  async function requestReschedule(booking:BookingRow) {
    const raw=rescheduleTimes[booking.id]?.trim();
    if(!raw){setError("Enter your preferred date and time (YYYY-MM-DDTHH:mm).");return;}
    const start=new Date(raw);
    if(Number.isNaN(start.getTime()) || start.getTime()<=Date.now()){setError("Choose a valid future date and time.");return;}
    const {data:auth}=await getSupabaseClient().auth.getUser();
    if(!auth.user){setError("Sign in to request a new session time.");return;}
    setRescheduleBusy(booking.id);setError("");setMessage("");
    try{
      const end=new Date(start.getTime()+60*60*1000);
      const {error}=await getSupabaseClient().from("studio_reschedule_requests").insert({
        booking_id:booking.id,client_id:auth.user.id,requested_starts_at:start.toISOString(),
        requested_ends_at:end.toISOString(),customer_note:rescheduleNotes[booking.id]?.trim()||null
      });
      if(error) throw error;
      setMessage("Your reschedule request has been sent. Your current booking remains unchanged until the studio confirms.");
      await loadBookings();
    }catch(e){setError(e instanceof Error?e.message:"Could not submit your reschedule request.");}
    finally{setRescheduleBusy(null);}
  }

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
      const amount = item.deposit_due_kobo || item.total_kobo;
      return <View key={item.id} style={s.bookingCard}>
        <Text style={s.goldLabel}>{item.status.toUpperCase()}</Text>
        <Text style={s.featureTitle}>Studio booking · {new Date(item.starts_at).toLocaleDateString()}</Text>
        <Text style={s.muted}>Reference {item.id.slice(0, 8).toUpperCase()}</Text>
        <Text style={s.bookingAmount}>₦{(amount / 100).toLocaleString("en-NG", { minimumFractionDigits: 2 })}</Text>
        <Pressable disabled={busy !== null || amount <= 0} onPress={() => void startPayment(item)} style={[s.goldButton, (busy !== null || amount <= 0) && { opacity: 0.55 }]}>
          {busy === item.id ? <ActivityIndicator color={C.navy} /> : <Text style={s.goldButtonText}>Continue to secure payment</Text>}
        </Pressable>
        <View style={{marginTop:20,paddingTop:16,borderTopWidth:1,borderTopColor:C.border}}>
          <Text style={s.featureTitle}>Need a different session time?</Text>
          <Text style={s.muted}>Request a new date. Your current booking stays unchanged until the studio confirms.</Text>
          <TextInput value={rescheduleTimes[item.id]??""} onChangeText={value=>setRescheduleTimes(v=>({...v,[item.id]:value}))} placeholder="YYYY-MM-DDTHH:mm (e.g. 2026-12-20T10:00)" style={s.revisionInput} autoCapitalize="none"/>
          <TextInput value={rescheduleNotes[item.id]??""} onChangeText={value=>setRescheduleNotes(v=>({...v,[item.id]:value}))} placeholder="Optional note for the studio" style={[s.revisionInput,{minHeight:58}]} multiline/>
          <Pressable disabled={rescheduleBusy!==null} onPress={()=>void requestReschedule(item)} style={[s.goldButton,rescheduleBusy===item.id&&{opacity:.6}]}>
            {rescheduleBusy===item.id?<ActivityIndicator color={C.navy}/>:<Text style={s.goldButtonText}>Request new time</Text>}
          </Pressable>
          {rescheduleRequests.filter(request=>request.booking_id===item.id).map(request=><Text key={request.id} style={s.muted}>Request {request.status} · {new Date(request.requested_starts_at).toLocaleString()}</Text>)}
        </View>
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
 page:{flex:1,backgroundColor:C.canvas},galleryCard:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:16,padding:16,marginTop:16},galleryGrid:{flexDirection:"row",flexWrap:"wrap",gap:10,marginTop:14},galleryPhoto:{width:"47%",minHeight:165,backgroundColor:C.canvas,borderRadius:10,padding:8,justifyContent:"space-between"},galleryPhotoFrame:{height:130,alignItems:"center",justifyContent:"center"},revisionInput:{minHeight:75,borderWidth:1,borderColor:C.border,borderRadius:10,padding:10,marginTop:10,color:C.navy,textAlignVertical:"top"},chatHeader:{paddingHorizontal:20,paddingVertical:16,backgroundColor:C.white,borderBottomWidth:1,borderBottomColor:C.border,flexDirection:"row",justifyContent:"space-between",alignItems:"center"},chatStatus:{fontSize:9,color:C.gold,fontWeight:"800",letterSpacing:1},chatMessages:{padding:18,paddingBottom:24},chatBubble:{maxWidth:"86%",padding:13,borderRadius:15,marginTop:12},chatMine:{alignSelf:"flex-end",backgroundColor:C.navy,borderBottomRightRadius:4},chatTheirs:{alignSelf:"flex-start",backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderBottomLeftRadius:4},chatBody:{fontSize:13,lineHeight:19,color:C.navy},chatTime:{fontSize:9,color:C.muted,marginTop:6},chatComposer:{flexDirection:"row",alignItems:"flex-end",gap:9,padding:12,backgroundColor:C.white,borderTopWidth:1,borderTopColor:C.border},chatInput:{flex:1,maxHeight:110,minHeight:42,backgroundColor:C.canvas,borderRadius:12,paddingHorizontal:13,paddingVertical:10,color:C.navy,fontSize:13},chatSend:{backgroundColor:C.gold,borderRadius:11,paddingHorizontal:17,paddingVertical:13},chatSendText:{fontSize:12,fontWeight:"900",color:C.navy},bookingContent:{padding:22,paddingBottom:50},bookingCard:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:17,padding:18,marginTop:16},bookingAmount:{fontSize:22,fontWeight:"800",color:C.navy,marginTop:14},checkoutCard:{backgroundColor:C.navy,borderRadius:17,padding:18,marginTop:18},successText:{color:C.success,fontSize:13,lineHeight:20,marginTop:16},errorText:{color:C.danger,fontSize:13,lineHeight:20,marginTop:16},sectionHead:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginTop:28,marginBottom:12},top:{height:58,paddingHorizontal:22,flexDirection:"row",alignItems:"center",borderBottomWidth:1,borderBottomColor:C.border},brand:{fontSize:16,fontWeight:"900",letterSpacing:3,color:C.navy},topMeta:{fontSize:9,letterSpacing:2,color:C.muted,marginLeft:9,marginTop:4},screen:{flex:1},content:{padding:22,paddingBottom:110},empty:{flex:1,padding:22,paddingTop:28},eyebrow:{fontSize:10,fontWeight:"800",letterSpacing:2,color:C.gold},heading:{fontSize:32,lineHeight:39,fontWeight:"700",color:C.navy,marginTop:12},muted:{fontSize:13,lineHeight:20,color:C.muted,marginTop:8},hero:{backgroundColor:C.navy,borderRadius:22,padding:22,marginTop:26},goldLabel:{fontSize:10,fontWeight:"800",letterSpacing:1.6,color:C.gold},heroTitle:{fontSize:25,lineHeight:31,fontWeight:"700",color:C.white,marginTop:12},heroCopy:{fontSize:13,lineHeight:20,color:"#D9DFE8",marginTop:8},goldButton:{alignSelf:"flex-start",backgroundColor:C.gold,paddingHorizontal:17,paddingVertical:13,borderRadius:11,marginTop:19},goldButtonText:{color:C.navy,fontWeight:"800",fontSize:13},section:{fontSize:18,fontWeight:"700",color:C.navy,marginTop:28,marginBottom:12},feature:{flexDirection:"row",alignItems:"center",backgroundColor:C.white,borderRadius:14,padding:15,marginBottom:10,borderWidth:1,borderColor:C.border},featureIcon:{fontSize:23,color:C.gold,width:38},link:{fontSize:11,fontWeight:"800",color:C.gold},serviceCard:{flexDirection:"row",alignItems:"center",gap:12,backgroundColor:C.white,borderRadius:15,padding:15,marginTop:10,borderWidth:1,borderColor:C.border},serviceMark:{width:42,height:42,borderRadius:12,backgroundColor:"#F5F0E7",alignItems:"center",justifyContent:"center"},serviceMarkText:{fontSize:21,color:C.gold},serviceMeta:{fontSize:9,letterSpacing:1,color:C.gold,fontWeight:"800",marginTop:9},showcaseCard:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:17,padding:22,marginTop:10,alignItems:"flex-start"},showcaseIcon:{fontSize:34,color:C.gold,marginBottom:10},reviewCard:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:17,padding:20,marginTop:10},reviewStars:{fontSize:17,letterSpacing:3,color:C.gold,marginBottom:10},featureText:{flex:1},featureTitle:{fontSize:14,fontWeight:"700",color:C.navy},placeholder:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:17,padding:22,alignItems:"center",marginTop:26},placeholderIcon:{fontSize:34,color:C.gold,marginBottom:10},profileCard:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:17,padding:20,alignItems:"center",marginTop:24},avatar:{width:58,height:58,borderRadius:29,backgroundColor:C.navy,alignItems:"center",justifyContent:"center",marginBottom:12},avatarText:{fontSize:24,color:C.gold,fontWeight:"800"},profileRow:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:13,padding:17,marginTop:12,flexDirection:"row",justifyContent:"space-between",alignItems:"center"},nav:{height:72,backgroundColor:C.white,borderTopWidth:1,borderTopColor:C.border,flexDirection:"row",justifyContent:"space-around",alignItems:"center",paddingHorizontal:8},navItem:{alignItems:"center",justifyContent:"center",width:"23%"},navIcon:{fontSize:20,color:C.muted},navText:{fontSize:10,color:C.muted,marginTop:3},navActive:{color:C.navy,fontWeight:"800"},fab:{position:"absolute",bottom:84,alignSelf:"center",backgroundColor:C.gold,borderRadius:30,paddingHorizontal:23,paddingVertical:13,elevation:8,shadowColor:C.navy,shadowOpacity:.18,shadowRadius:12,shadowOffset:{width:0,height:5}},fabText:{fontSize:14,color:C.navy,fontWeight:"900"}
});
