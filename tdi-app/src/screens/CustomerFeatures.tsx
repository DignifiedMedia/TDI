import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import ViewShot from "react-native-view-shot";
import { getSupabaseClient } from "../../vendor/shared/supabase/client";
import { useAuth } from "../auth/AuthProvider";

type Feature = "coins" | "archive" | "covers" | "storage";
type LedgerRow = { id: string; entry_type: string; amount: number; balance_after: number; note: string | null; created_at: string };
type ArchiveRequest = { id: string; description: string; status: string; quoted_amount_kobo: number | null; created_at: string };
type StoragePlan = { id: string; name: string; description: string | null; price_kobo: number; billing_interval_days: number; storage_limit_bytes: number; retention_days: number };
type Subscription = { id: string; status: string; ends_at: string; plan: StoragePlan | null };
type CoverTemplate = { id: string; template_key: string; category: string; title: string; subtitle: string; background_color: string; accent_color: string };
type Photo = { id: string; storage_path: string; galleries: { title: string; client_id: string; delivered_at: string | null } };

const fallbackTemplates: CoverTemplate[] = [
  { id: "wedding-classic", template_key: "wedding-classic", category: "wedding", title: "Our Wedding", subtitle: "A day to remember", background_color: "#17243D", accent_color: "#D7B777" },
  { id: "birthday-celebration", template_key: "birthday-celebration", category: "birthday", title: "Birthday Moments", subtitle: "A year more beautiful", background_color: "#7B344B", accent_color: "#F2C5A5" },
  { id: "newborn-welcome", template_key: "newborn-welcome", category: "newborn", title: "Hello, Little One", subtitle: "Our newest blessing", background_color: "#E9E1D5", accent_color: "#9B8064" },
];
const navy = "#17243D";
const gold = "#B38A48";
const money = (kobo: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(kobo / 100);
const readableBytes = (bytes: number) => bytes >= 1024 ** 3 ? `${(bytes / 1024 ** 3).toFixed(1)} GB` : `${Math.round(bytes / 1024 ** 2)} MB`;

export function CustomerFeatures({ onBack, guestMode = false }: { onBack: () => void; guestMode?: boolean }) {
  const { user } = useAuth();
  const [feature, setFeature] = useState<Feature>("coins");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [balance, setBalance] = useState(0);
  const [ledger, setLedger] = useState<LedgerRow[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [archiveRequests, setArchiveRequests] = useState<ArchiveRequest[]>([]);
  const [archiveDescription, setArchiveDescription] = useState("");
  const [plans, setPlans] = useState<StoragePlan[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [templates, setTemplates] = useState<CoverTemplate[]>(fallbackTemplates);
  const [selectedTemplate, setSelectedTemplate] = useState<CoverTemplate>(fallbackTemplates[0]);
  const [coverPhoto, setCoverPhoto] = useState<string | null>(null);
  const [coverShot, setCoverShot] = useState<string | null>(null);
  const [pendingOrder, setPendingOrder] = useState<{ id: string; reference: string } | null>(null);

  const loadCoins = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const supabase = getSupabaseClient();
    const [wallet, history, photoRows] = await Promise.all([
      supabase.from("coin_wallets").select("balance").eq("user_id", user.id).maybeSingle(),
      supabase.from("coin_ledger").select("id,entry_type,amount,balance_after,note,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(25),
      supabase.from("photos").select("id,storage_path,galleries!inner(title,client_id,delivered_at)").eq("galleries.client_id", user.id).not("galleries.delivered_at", "is", null).limit(25),
    ]);
    if (wallet.error) Alert.alert("Coins unavailable", wallet.error.message);
    else setBalance(wallet.data?.balance ?? 0);
    if (history.error) Alert.alert("Coin history unavailable", history.error.message);
    else setLedger((history.data ?? []) as LedgerRow[]);
    if (photoRows.error) Alert.alert("Photos unavailable", photoRows.error.message);
    else setPhotos((photoRows.data ?? []) as unknown as Photo[]);
    setLoading(false);
  }, [user]);

  const loadArchive = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await getSupabaseClient().from("archive_retrieval_requests")
      .select("id,description,status,quoted_amount_kobo,created_at").eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (error) Alert.alert("Archive unavailable", error.message);
    else setArchiveRequests((data ?? []) as ArchiveRequest[]);
    setLoading(false);
  }, [user]);

  const loadStorage = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const supabase = getSupabaseClient();
    const [planRows, subscriptionRows] = await Promise.all([
      supabase.from("storage_plans").select("id,name,description,price_kobo,billing_interval_days,storage_limit_bytes,retention_days").eq("is_active", true).order("price_kobo"),
      supabase.from("storage_subscriptions").select("id,status,ends_at,plan:storage_plans(id,name,description,price_kobo,billing_interval_days,storage_limit_bytes,retention_days)").eq("user_id", user.id).order("ends_at", { ascending: false }),
    ]);
    if (planRows.error) Alert.alert("Storage plans unavailable", planRows.error.message);
    else setPlans((planRows.data ?? []) as StoragePlan[]);
    if (subscriptionRows.error) Alert.alert("Subscription history unavailable", subscriptionRows.error.message);
    else setSubscriptions((subscriptionRows.data ?? []) as unknown as Subscription[]);
    setLoading(false);
  }, [user]);

  const loadTemplates = useCallback(async () => {
    const { data, error } = await getSupabaseClient().from("cover_templates")
      .select("id,template_key,category,title,subtitle,background_color,accent_color")
      .eq("is_active", true).order("category");
    if (!error && data?.length) {
      setTemplates(data as CoverTemplate[]);
      setSelectedTemplate(data[0] as CoverTemplate);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    if (feature === "coins") void loadCoins();
    if (feature === "archive") void loadArchive();
    if (feature === "covers") void loadTemplates();
    if (feature === "storage") void loadStorage();
  }, [feature, user, loadCoins, loadArchive, loadTemplates, loadStorage]);

  async function redeemPhoto(photoId: string) {
    if (!user) return;
    setBusy(true);
    const { data, error } = await getSupabaseClient().functions.invoke("coin-redownload", { body: { photo_id: photoId } });
    setBusy(false);
    if (error || !data?.url) { Alert.alert("Download unavailable", data?.error || error?.message || "Please try again."); return; }
    setBalance(Number(data.wallet_balance ?? balance));
    Alert.alert(data.already_unlocked ? "Photo already unlocked" : "Photo unlocked", data.already_unlocked ? "You can download this photo again." : `${data.coins_charged} Dignified Coins used.`);
    await Linking.openURL(data.url);
    await loadCoins();
  }

  async function submitArchiveRequest() {
    if (!user || archiveDescription.trim().length < 10) {
      Alert.alert("Add more detail", "Describe the lost session in at least 10 characters.");
      return;
    }
    setBusy(true);
    const { error } = await getSupabaseClient().from("archive_retrieval_requests").insert({ user_id: user.id, description: archiveDescription.trim() });
    setBusy(false);
    if (error) { Alert.alert("Request not sent", error.message); return; }
    setArchiveDescription("");
    Alert.alert("Request submitted", "The studio will check whether your original photographs can be recovered and add a quote if available.");
    await loadArchive();
  }

  async function startPurchase(orderType: "archive_retrieval" | "storage_subscription", targetId: string) {
    setBusy(true);
    const body = orderType === "archive_retrieval" ? { action: "initialize", order_type: orderType, archive_request_id: targetId } : { action: "initialize", order_type: orderType, storage_plan_id: targetId };
    const { data, error } = await getSupabaseClient().functions.invoke("customer-purchases", { body });
    setBusy(false);
    if (error || !data?.authorization_url) { Alert.alert("Payment unavailable", data?.error || error?.message || "Please try again."); return; }
    setPendingOrder({ id: data.order_id, reference: data.reference });
    await Linking.openURL(data.authorization_url);
  }

  async function verifyPurchase() {
    if (!pendingOrder) return;
    setBusy(true);
    const { data, error } = await getSupabaseClient().functions.invoke("customer-purchases", { body: { action: "verify", order_id: pendingOrder.id, reference: pendingOrder.reference } });
    setBusy(false);
    if (error || data?.status !== "success") { Alert.alert("Payment not confirmed", data?.error || error?.message || "Try again after completing checkout."); return; }
    setPendingOrder(null);
    Alert.alert("Payment confirmed", "Your purchase has been recorded.");
    if (feature === "archive") await loadArchive();
    if (feature === "storage") await loadStorage();
  }

  async function chooseCoverPhoto() {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert("Photo permission needed", "Allow access to your photos to create a cover."); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsEditing: true, aspect: [3, 4], quality: 0.9 });
    if (!result.canceled && result.assets[0]) setCoverPhoto(result.assets[0].uri);
  }

  async function exportCover(share: boolean) {
    if (!coverPhoto) { Alert.alert("Choose a photo", "Select one of your photos to place in the cover first."); return; }
    if (!coverShot.current) return;
    setBusy(true);
    try {
      const uri = await coverShot.current.capture();
      if (share) {
        if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device.");
        await Sharing.shareAsync(uri, { mimeType: "image/jpeg", dialogTitle: "Share your Dignified Media cover" });
      } else {
        const permission = await MediaLibrary.requestPermissionsAsync();
        if (!permission.granted) throw new Error("Allow photo-library access to save the cover.");
        await MediaLibrary.saveToLibraryAsync(uri);
        Alert.alert("Cover saved", "Your cover is now in your phone's photo library.");
      }
    } catch (error) {
      Alert.alert("Could not export cover", error instanceof Error ? error.message : "Please try again.");
    } finally { setBusy(false); }
  }

  if (guestMode || !user) return <View style={s.page}><Text style={s.heading}>Customer services</Text><Text style={s.muted}>Sign in to use Dignified Coins, archive retrieval and storage services.</Text><Pressable onPress={onBack} style={s.secondary}><Text style={s.secondaryText}>Back</Text></Pressable></View>;

  return <View style={s.page}>
    <View style={s.top}><Pressable onPress={onBack}><Text style={s.back}>‹ Back</Text></Pressable><Text style={s.brand}>CUSTOMER SERVICES</Text></View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.nav}>
      {(["coins","archive","covers","storage"] as Feature[]).map(item => <Pressable key={item} onPress={() => setFeature(item)} style={[s.navItem, feature === item && s.navActive]}><Text style={[s.navText, feature === item && s.navTextActive]}>{item === "coins" ? "Dignified Coins" : item === "archive" ? "Archive" : item === "covers" ? "Cover Templates" : "Storage"}</Text></Pressable>)}
    </ScrollView>
    <ScrollView contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
      {loading && <ActivityIndicator color={gold} style={{ marginVertical: 14 }} />}
      {feature === "coins" && <>
        <Text style={s.heading}>Dignified Coins</Text><Text style={s.muted}>Earn coins from completed studio sessions. Use them to unlock photo re-downloads. Coins have no cash value and cannot be withdrawn.</Text>
        <View style={s.balanceCard}><Text style={s.balanceLabel}>YOUR COIN BALANCE</Text><Text style={s.balance}>{balance.toLocaleString()} <Text style={s.coinUnit}>COINS</Text></Text><Text style={s.balanceFoot}>Rewards are credited when a studio booking is marked ready.</Text></View>
        <Text style={s.section}>Re-download a delivered photo</Text>
        {photos.length === 0 ? <Empty title="No delivered photos yet" body="Delivered photos eligible for re-download will appear here." /> : photos.map(photo => <View key={photo.id} style={s.itemCard}><Text style={s.itemTitle}>{photo.galleries?.title || "Your photo"}</Text><Text style={s.muted}>Unlock once with coins, then download again without another charge.</Text><Pressable disabled={busy} onPress={() => redeemPhoto(photo.id)} style={s.primary}><Text style={s.primaryText}>{busy ? "Please wait…" : "Unlock / download photo"}</Text></Pressable></View>)}
        <Text style={s.section}>Coin activity</Text>{ledger.length === 0 ? <Empty title="No coin activity" body="Your rewards and redemptions will appear here." /> : ledger.map(row => <View key={row.id} style={s.ledgerRow}><View style={{ flex: 1 }}><Text style={s.itemTitle}>{row.note || row.entry_type.replaceAll("_"," ")}</Text><Text style={s.small}>{new Date(row.created_at).toLocaleDateString()}</Text></View><Text style={[s.amount, row.amount > 0 ? s.positive : s.negative]}>{row.amount > 0 ? "+" : ""}{row.amount}</Text></View>)}
      </>}
      {feature === "archive" && <>
        <Text style={s.heading}>Photo Archive</Text><Text style={s.muted}>Request recovery of lost photographs. The studio will check whether the originals are still available before quoting a retrieval fee.</Text>
        <View style={s.itemCard}><Text style={s.itemTitle}>New recovery request</Text><TextInput value={archiveDescription} onChangeText={setArchiveDescription} multiline placeholder="Tell us the session type, approximate date, name used for booking and any details that can help us locate the photos." style={[s.input,{minHeight:104,textAlignVertical:"top"}]} /><Pressable disabled={busy} onPress={submitArchiveRequest} style={s.primary}><Text style={s.primaryText}>{busy ? "Submitting…" : "Submit archive request"}</Text></Pressable></View>
        <Text style={s.section}>Your requests</Text>
        {archiveRequests.length === 0 ? <Empty title="No archive requests" body="Your retrieval requests and quotes will appear here." /> : archiveRequests.map(request => <View key={request.id} style={s.itemCard}><Text style={s.itemTitle}>Request · {new Date(request.created_at).toLocaleDateString()}</Text><Text style={s.muted}>{request.description}</Text><View style={s.statusLine}><Text style={s.status}>{request.status.replaceAll("_"," ").toUpperCase()}</Text>{request.quoted_amount_kobo ? <Text style={s.amount}>{money(request.quoted_amount_kobo)}</Text> : null}</View>{request.status === "quoted" && request.quoted_amount_kobo ? <Pressable disabled={busy} onPress={() => startPurchase("archive_retrieval",request.id)} style={s.primary}><Text style={s.primaryText}>Pay retrieval fee</Text></Pressable> : null}</View>)}
        {pendingOrder && <Pressable disabled={busy} onPress={verifyPurchase} style={s.secondary}><Text style={s.secondaryText}>I've completed payment — verify</Text></Pressable>}
      </>}
      {feature === "covers" && <>
        <Text style={s.heading}>Cover Templates</Text><Text style={s.muted}>Create a polished cover for WhatsApp or Facebook Status using a photo from your phone.</Text>
        <View style={s.templateRow}>{templates.map(template => <Pressable key={template.id} onPress={() => setSelectedTemplate(template)} style={[s.templateChoice, selectedTemplate.id === template.id && s.templateSelected]}><Text style={s.itemTitle}>{template.category[0].toUpperCase()+template.category.slice(1)}</Text><Text style={s.small}>{template.title}</Text></Pressable>)}</View>
        <Pressable onPress={chooseCoverPhoto} style={s.secondary}><Text style={s.secondaryText}>{coverPhoto ? "Choose a different photo" : "Choose photo from phone"}</Text></Pressable>
        <ViewShot ref={coverShot} options={{ format: "jpg", quality: 0.94 }} style={s.coverShot}>
          <View style={[s.coverCanvas,{backgroundColor:selectedTemplate.background_color}]}>
            {coverPhoto ? <Image source={{uri:coverPhoto}} style={s.coverImage} resizeMode="cover" /> : <View style={s.coverPlaceholder}><Text style={s.coverPlaceholderText}>YOUR PHOTO</Text></View>}
            <View style={[s.coverOverlay,{borderColor:selectedTemplate.accent_color}]}><Text style={[s.coverBrand,{color:selectedTemplate.accent_color}]}>DIGNIFIED MEDIA</Text><View style={[s.coverRule,{backgroundColor:selectedTemplate.accent_color}]} /><Text style={s.coverTitle}>{selectedTemplate.title}</Text><Text style={[s.coverSubtitle,{color:selectedTemplate.accent_color}]}>{selectedTemplate.subtitle}</Text></View>
          </View>
        </ViewShot>
        <Text style={s.small}>Preview uses a 3:4 portrait layout. Select a photo, then save it to your phone or share it from the system share sheet.</Text>
        <View style={s.actionRow}><Pressable disabled={busy || !coverPhoto} onPress={() => exportCover(false)} style={[s.primary,{flex:1}]}><Text style={s.primaryText}>Save cover</Text></Pressable><Pressable disabled={busy || !coverPhoto} onPress={() => exportCover(true)} style={[s.secondary,{flex:1}]}><Text style={s.secondaryText}>Share cover</Text></Pressable></View>
      </>}
      {feature === "storage" && <>
        <Text style={s.heading}>Photo Storage</Text><Text style={s.muted}>Keep your delivered galleries available for longer with a storage subscription. Plans and prices are published by the studio.</Text>
        <Text style={s.section}>Available plans</Text>{plans.length === 0 ? <Empty title="No storage plans published" body="The studio has not configured subscription pricing yet. You can still access your existing delivered galleries." /> : plans.map(plan => <View key={plan.id} style={s.itemCard}><Text style={s.itemTitle}>{plan.name}</Text><Text style={s.amount}>{money(plan.price_kobo)} / {plan.billing_interval_days} days</Text><Text style={s.muted}>{plan.description || "Secure storage for your delivered photo memories."}</Text><Text style={s.small}>{readableBytes(plan.storage_limit_bytes)} storage · {plan.retention_days} days retention</Text><Pressable disabled={busy} onPress={() => startPurchase("storage_subscription",plan.id)} style={s.primary}><Text style={s.primaryText}>Subscribe</Text></Pressable></View>)}
        <Text style={s.section}>Your subscriptions</Text>{subscriptions.length === 0 ? <Empty title="No active subscriptions" body="Your storage subscriptions will appear here after a successful payment." /> : subscriptions.map(sub => <View key={sub.id} style={s.itemCard}><Text style={s.itemTitle}>{sub.plan?.name || "Photo storage"}</Text><Text style={s.status}>{sub.status.toUpperCase()}</Text><Text style={s.small}>Valid until {new Date(sub.ends_at).toLocaleDateString()}</Text></View>)}
        {pendingOrder && <Pressable disabled={busy} onPress={verifyPurchase} style={s.secondary}><Text style={s.secondaryText}>I've completed payment — verify</Text></Pressable>}
      </>}
    </ScrollView>
  </View>;
}

function Empty({ title, body }: { title: string; body: string }) {
  return <View style={s.empty}><Text style={s.itemTitle}>{title}</Text><Text style={s.muted}>{body}</Text></View>;
}

const s = StyleSheet.create({
  page:{flex:1,backgroundColor:"#F7F7F5"},top:{height:54,paddingHorizontal:20,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{color:gold,fontWeight:"700",fontSize:15},brand:{color:navy,fontWeight:"900",letterSpacing:1.5,fontSize:11},
  nav:{paddingHorizontal:16,paddingVertical:9,gap:8},navItem:{paddingHorizontal:13,paddingVertical:10,borderRadius:18,backgroundColor:"#EDEEEB"},navActive:{backgroundColor:navy},navText:{color:"#646B76",fontSize:12,fontWeight:"700"},navTextActive:{color:"#FFF"},
  body:{padding:20,paddingBottom:48},heading:{fontSize:26,fontWeight:"800",color:navy,marginTop:8},muted:{fontSize:13,color:"#747B86",lineHeight:20,marginTop:7},section:{fontSize:17,fontWeight:"800",color:navy,marginTop:25,marginBottom:10},
  balanceCard:{backgroundColor:navy,borderRadius:18,padding:20,marginTop:20},balanceLabel:{fontSize:10,color:"#D9B979",fontWeight:"800",letterSpacing:1.5},balance:{fontSize:34,fontWeight:"900",color:"#FFF",marginTop:8},coinUnit:{fontSize:12,color:"#D9B979"},balanceFoot:{fontSize:11,color:"#D5DAE2",marginTop:8},
  itemCard:{backgroundColor:"#FFF",borderRadius:14,borderWidth:1,borderColor:"#E2E4E7",padding:15,marginTop:12},itemTitle:{fontSize:14,fontWeight:"800",color:navy},small:{fontSize:11,color:"#8B919B",marginTop:5},primary:{backgroundColor:navy,borderRadius:10,padding:13,alignItems:"center",justifyContent:"center",marginTop:13},primaryText:{color:"#FFF",fontSize:12,fontWeight:"800"},secondary:{borderWidth:1,borderColor:"#D5D9DF",borderRadius:10,padding:13,alignItems:"center",justifyContent:"center",marginTop:13},secondaryText:{color:navy,fontSize:12,fontWeight:"800"},
  ledgerRow:{backgroundColor:"#FFF",borderBottomWidth:1,borderColor:"#ECEDEF",paddingVertical:13,flexDirection:"row",alignItems:"center"},amount:{fontSize:14,fontWeight:"900",color:navy},positive:{color:"#2D8057"},negative:{color:"#A64D4D"},empty:{padding:17,backgroundColor:"#FFF",borderRadius:13,borderWidth:1,borderColor:"#E2E4E7",marginTop:12},
  input:{backgroundColor:"#FFF",borderColor:"#DDE0E4",borderWidth:1,borderRadius:10,padding:12,color:navy,fontSize:13,marginTop:12},statusLine:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:12},status:{fontSize:10,color:gold,fontWeight:"900",letterSpacing:1},templateRow:{flexDirection:"row",gap:8,marginTop:18},templateChoice:{flex:1,backgroundColor:"#FFF",borderRadius:10,padding:10,borderWidth:1,borderColor:"#E2E4E7"},templateSelected:{borderColor:gold,backgroundColor:"#FBF8F1"},
  coverShot:{alignSelf:"center",width:300,height:400,marginTop:18,overflow:"hidden"},coverCanvas:{width:300,height:400,alignItems:"center",justifyContent:"center",position:"relative"},coverImage:{width:300,height:400,position:"absolute"},coverPlaceholder:{width:300,height:400,alignItems:"center",justifyContent:"center",backgroundColor:"#D7D9DC"},coverPlaceholderText:{color:"#737985",fontWeight:"800",letterSpacing:2},coverOverlay:{position:"absolute",left:18,right:18,bottom:18,padding:17,borderWidth:1,backgroundColor:"rgba(20,30,48,0.76)",alignItems:"center"},coverBrand:{fontSize:9,fontWeight:"900",letterSpacing:2},coverRule:{height:1,width:48,marginVertical:10},coverTitle:{fontSize:24,fontWeight:"900",color:"#FFF",textAlign:"center"},coverSubtitle:{fontSize:12,marginTop:6,fontWeight:"600"},actionRow:{flexDirection:"row",gap:10,marginTop:12}
});
