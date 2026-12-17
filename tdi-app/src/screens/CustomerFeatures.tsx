import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as MediaLibrary from "expo-media-library";
import * as Sharing from "expo-sharing";
import ViewShot from "react-native-view-shot";
import { getSupabaseClient } from "../../vendor/shared/supabase/client";
import { useAuth } from "../auth/AuthProvider";

type Feature = "coins" | "archive" | "covers" | "storage";
type Template = { id:string; template_key:string; category:string; title:string; subtitle:string; background_color:string; accent_color:string };
type Plan = { id:string; name:string; description:string|null; price_kobo:number; billing_interval_days:number; storage_limit_bytes:number; retention_days:number };
type Ledger = { id:string; entry_type:string; amount:number; note:string|null; created_at:string };
type Archive = { id:string; description:string; status:string; quoted_amount_kobo:number|null; recovered_gallery_id:string|null; created_at:string };
type Photo = { id:string; galleries:{title:string} };
const NativeViewShot = ViewShot as unknown as React.ComponentType<any>;
const navy="#17243D", gold="#B38A48";
const fallback:Template[]=[
{id:"wedding-classic",template_key:"wedding-classic",category:"wedding",title:"Our Wedding",subtitle:"A day to remember",background_color:"#17243D",accent_color:"#D7B777"},
{id:"birthday-celebration",template_key:"birthday-celebration",category:"birthday",title:"Birthday Moments",subtitle:"A year more beautiful",background_color:"#7B344B",accent_color:"#F2C5A5"},
{id:"newborn-welcome",template_key:"newborn-welcome",category:"newborn",title:"Hello, Little One",subtitle:"Our newest blessing",background_color:"#E9E1D5",accent_color:"#9B8064"}
];
const money=(v:number)=>new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN",maximumFractionDigits:0}).format(v/100);
const bytes=(v:number)=>v>=1024**3?(v/1024**3).toFixed(1)+" GB":Math.round(v/1024**2)+" MB";

export function CustomerFeatures({onBack,onOpenGallery,guestMode=false}:{onBack:()=>void;onOpenGallery?:()=>void;guestMode?:boolean}) {
 const {user}=useAuth();
 const [feature,setFeature]=useState<Feature>("coins"),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false);
 const [balance,setBalance]=useState(0),[coinCost,setCoinCost]=useState(10),[sessionReward,setSessionReward]=useState(100),[ledger,setLedger]=useState<Ledger[]>([]),[photos,setPhotos]=useState<Photo[]>([]);
 const [archives,setArchives]=useState<Archive[]>([]),[description,setDescription]=useState("");
 const [plans,setPlans]=useState<Plan[]>([]),[subscriptions,setSubscriptions]=useState<any[]>([]);
 const [templates,setTemplates]=useState<Template[]>(fallback),[selected,setSelected]=useState<Template>(fallback[0]),[photoUri,setPhotoUri]=useState<string|null>(null);
 const [pending,setPending]=useState<{id:string;reference:string}|null>(null);
 const coverShot=useRef<any>(null);

 const loadCoins=useCallback(async()=>{
  if(!user)return;setLoading(true);const db=getSupabaseClient();
  const [w,l,p,settings]=await Promise.all([
   db.from("coin_wallets").select("balance").eq("user_id",user.id).maybeSingle(),
   db.from("coin_ledger").select("id,entry_type,amount,note,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(25),
   db.from("photos").select("id,galleries!inner(title,client_id,delivered_at)").eq("galleries.client_id",user.id).not("galleries.delivered_at","is",null).limit(25),
   db.from("studio_loyalty_settings").select("coins_per_completed_session,coins_per_photo_redownload").eq("id",true).maybeSingle()
  ]);
  if(w.error)Alert.alert("Coins unavailable",w.error.message);else setBalance(w.data?.balance??0);
  if(l.error)Alert.alert("Coin history unavailable",l.error.message);else setLedger((l.data??[]) as Ledger[]);
  if(p.error)Alert.alert("Photos unavailable",p.error.message);else setPhotos((p.data??[]) as unknown as Photo[]);
  if(settings.data){setCoinCost(Number(settings.data.coins_per_photo_redownload));setSessionReward(Number(settings.data.coins_per_completed_session));}
  setLoading(false);
 },[user]);
 const loadArchives=useCallback(async()=>{
  if(!user)return;setLoading(true);const {data,error}=await getSupabaseClient().from("archive_retrieval_requests").select("id,description,status,quoted_amount_kobo,recovered_gallery_id,created_at").eq("user_id",user.id).order("created_at",{ascending:false});
  if(error)Alert.alert("Archive unavailable",error.message);else setArchives((data??[]) as Archive[]);setLoading(false);
 },[user]);
 const loadStorage=useCallback(async()=>{
  if(!user)return;setLoading(true);const db=getSupabaseClient();
  const [p,s]=await Promise.all([
   db.from("storage_plans").select("id,name,description,price_kobo,billing_interval_days,storage_limit_bytes,retention_days").eq("is_active",true).order("price_kobo"),
   db.from("storage_subscriptions").select("id,status,ends_at,plan:storage_plans(name)").eq("user_id",user.id).order("ends_at",{ascending:false})
  ]);
  if(p.error)Alert.alert("Storage plans unavailable",p.error.message);else setPlans((p.data??[]) as Plan[]);
  if(s.error)Alert.alert("Subscriptions unavailable",s.error.message);else setSubscriptions(s.data??[]);
  setLoading(false);
 },[user]);
 const loadTemplates=useCallback(async()=>{
  const {data}=await getSupabaseClient().from("cover_templates").select("id,template_key,category,title,subtitle,background_color,accent_color").eq("is_active",true).order("category");
  if(data?.length){setTemplates(data as Template[]);setSelected(data[0] as Template);}
 },[]);
 useEffect(()=>{if(!user)return;if(feature==="coins")void loadCoins();if(feature==="archive")void loadArchives();if(feature==="storage")void loadStorage();if(feature==="covers")void loadTemplates();},[feature,user,loadCoins,loadArchives,loadStorage,loadTemplates]);

 async function redeem(id:string){
  setBusy(true);const {data,error}=await getSupabaseClient().functions.invoke("coin-redownload",{body:{photo_id:id}});setBusy(false);
  if(error||!data?.url){Alert.alert("Download unavailable",data?.error||error?.message||"Please try again.");return;}
  setBalance(Number(data.wallet_balance??balance));await Linking.openURL(data.url);await loadCoins();
 }
 async function submitArchive(){
  if(!user||description.trim().length<10){Alert.alert("Add more detail","Describe the lost session in at least 10 characters.");return;}
  setBusy(true);const {error}=await getSupabaseClient().from("archive_retrieval_requests").insert({user_id:user.id,description:description.trim()});setBusy(false);
  if(error){Alert.alert("Request not sent",error.message);return;}setDescription("");Alert.alert("Request submitted","The studio will check whether the original photographs can be recovered and add a quote if available.");await loadArchives();
 }
 async function purchase(type:"archive_retrieval"|"storage_subscription",id:string){
  setBusy(true);const body=type==="archive_retrieval"?{action:"initialize",order_type:type,archive_request_id:id}:{action:"initialize",order_type:type,storage_plan_id:id};
  const {data,error}=await getSupabaseClient().functions.invoke("customer-purchases",{body});setBusy(false);
  if(error||!data?.authorization_url){Alert.alert("Payment unavailable",data?.error||error?.message||"Please try again.");return;}
  setPending({id:data.order_id,reference:data.reference});await Linking.openURL(data.authorization_url);
 }
 async function verify(){
  if(!pending)return;setBusy(true);const {data,error}=await getSupabaseClient().functions.invoke("customer-purchases",{body:{action:"verify",order_id:pending.id,reference:pending.reference}});setBusy(false);
  if(error||data?.status!=="success"){Alert.alert("Payment not confirmed",data?.error||error?.message||"Try again after completing checkout.");return;}
  setPending(null);Alert.alert("Payment confirmed","Your purchase has been recorded.");if(feature==="archive")await loadArchives();if(feature==="storage")await loadStorage();
 }
 async function pickPhoto(){
  const permission=await ImagePicker.requestMediaLibraryPermissionsAsync();if(!permission.granted){Alert.alert("Photo permission needed","Allow access to your photos to create a cover.");return;}
  const result=await ImagePicker.launchImageLibraryAsync({mediaTypes:["images"],allowsEditing:true,aspect:[3,4],quality:0.9});
  if(!result.canceled&&result.assets[0])setPhotoUri(result.assets[0].uri);
 }
 async function exportCover(share:boolean){
  if(!photoUri){Alert.alert("Choose a photo","Select a photo from your phone first.");return;}if(!coverShot.current)return;setBusy(true);
  try{const uri=await coverShot.current.capture();if(share){if(!(await Sharing.isAvailableAsync()))throw new Error("Sharing is not available on this device.");await Sharing.shareAsync(uri,{mimeType:"image/jpeg",dialogTitle:"Share your Dignified Media cover"});}
  else{const permission=await MediaLibrary.requestPermissionsAsync();if(!permission.granted)throw new Error("Allow photo-library access to save the cover.");await MediaLibrary.saveToLibraryAsync(uri);Alert.alert("Cover saved","Your cover is now in your phone's photo library.");}}
  catch(e){Alert.alert("Could not export cover",e instanceof Error?e.message:"Please try again.");}finally{setBusy(false);}
 }

 if(guestMode||!user)return <View style={s.page}><Text style={s.heading}>Customer services</Text><Text style={s.muted}>Sign in to use coins, archive retrieval and storage services.</Text><Pressable onPress={onBack} style={s.secondary}><Text style={s.secondaryText}>Back</Text></Pressable></View>;
 return <View style={s.page}>
  <View style={s.top}><Pressable onPress={onBack}><Text style={s.back}>‹ Back</Text></Pressable><Text style={s.brand}>CUSTOMER SERVICES</Text></View>
  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.nav}>{(["coins","archive","covers","storage"] as Feature[]).map(f=><Pressable key={f} onPress={()=>setFeature(f)} style={[s.navItem,feature===f&&s.navActive]}><Text style={[s.navText,feature===f&&s.navTextActive]}>{f==="coins"?"Dignified Coins":f==="archive"?"Archive":f==="covers"?"Cover Templates":"Storage"}</Text></Pressable>)}</ScrollView>
  <ScrollView contentContainerStyle={s.body}>{loading&&<ActivityIndicator color={gold} style={{marginVertical:12}}/>}
   {feature==="coins"&&<>
    <Text style={s.heading}>Dignified Coins</Text><Text style={s.muted}>Earn coins when a studio session is marked ready. Use them to unlock photo re-downloads. Coins have no cash value and cannot be withdrawn.</Text>
    <View style={s.balanceCard}><Text style={s.balanceLabel}>YOUR COIN BALANCE</Text><Text style={s.balance}>{balance.toLocaleString()} <Text style={s.coinUnit}>COINS</Text></Text><Text style={s.balanceFoot}>You earn {sessionReward} coins when a session is marked ready. Each photo costs {coinCost} coins to unlock once; later downloads are free.</Text></View>
    <Text style={s.section}>Delivered photos</Text>{photos.length===0?<Empty title="No delivered photos yet" body="Eligible delivered photos will appear here."/>:photos.map(p=><View key={p.id} style={s.card}><Text style={s.cardTitle}>{p.galleries?.title||"Your photo"}</Text><Text style={s.muted}>Unlock with coins, then download again without another charge.</Text><Pressable disabled={busy} onPress={()=>redeem(p.id)} style={s.primary}><Text style={s.primaryText}>{busy?"Please wait…":"Unlock / download photo"}</Text></Pressable></View>)}
    <Text style={s.section}>Coin activity</Text>{ledger.length===0?<Empty title="No coin activity" body="Rewards and redemptions appear here."/>:ledger.map(l=><View key={l.id} style={s.ledger}><View style={{flex:1}}><Text style={s.cardTitle}>{l.note||l.entry_type.replaceAll("_"," ")}</Text><Text style={s.small}>{new Date(l.created_at).toLocaleDateString()}</Text></View><Text style={[s.amount,l.amount>0?s.positive:s.negative]}>{l.amount>0?"+":""}{l.amount}</Text></View>)}
   </>}
   {feature==="archive"&&<>
    <Text style={s.heading}>Photo Archive</Text><Text style={s.muted}>Request recovery of lost photographs. The studio checks availability before quoting a retrieval fee.</Text>
    <View style={s.card}><Text style={s.cardTitle}>New recovery request</Text><TextInput value={description} onChangeText={setDescription} multiline placeholder="Session type, approximate date, name used for booking and any details that may help locate the photos." style={[s.input,{minHeight:100,textAlignVertical:"top"}]}/><Pressable disabled={busy} onPress={submitArchive} style={s.primary}><Text style={s.primaryText}>{busy?"Submitting…":"Submit archive request"}</Text></Pressable></View>
    <Text style={s.section}>Your requests</Text>{archives.length===0?<Empty title="No archive requests" body="Your requests and quotes will appear here."/>:archives.map(a=><View key={a.id} style={s.card}><Text style={s.cardTitle}>Request · {new Date(a.created_at).toLocaleDateString()}</Text><Text style={s.muted}>{a.description}</Text><View style={s.line}><Text style={s.status}>{a.status.replaceAll("_"," ").toUpperCase()}</Text>{a.quoted_amount_kobo?<Text style={s.amount}>{money(a.quoted_amount_kobo)}</Text>:null}</View>{a.status==="quoted"&&a.quoted_amount_kobo?<Pressable disabled={busy} onPress={()=>purchase("archive_retrieval",a.id)} style={s.primary}><Text style={s.primaryText}>Pay retrieval fee</Text></Pressable>:null}{a.status==="ready"&&a.recovered_gallery_id?<Pressable onPress={onOpenGallery} style={s.secondary}><Text style={s.secondaryText}>Open recovered gallery</Text></Pressable>:null}</View>)}
    {pending&&<Pressable disabled={busy} onPress={verify} style={s.secondary}><Text style={s.secondaryText}>I've completed payment — verify</Text></Pressable>}
   </>}
   {feature==="covers"&&<>
    <Text style={s.heading}>Cover Templates</Text><Text style={s.muted}>Create a portrait cover for WhatsApp or Facebook Status using a photo from your phone.</Text>
    <View style={s.templateRow}>{templates.map(t=><Pressable key={t.id} onPress={()=>setSelected(t)} style={[s.templateChoice,selected.id===t.id&&s.templateSelected]}><Text style={s.cardTitle}>{t.category[0].toUpperCase()+t.category.slice(1)}</Text><Text style={s.small}>{t.title}</Text></Pressable>)}</View>
    <Pressable onPress={pickPhoto} style={s.secondary}><Text style={s.secondaryText}>{photoUri?"Choose a different photo":"Choose photo from phone"}</Text></Pressable>
    <NativeViewShot ref={coverShot} options={{format:"jpg",quality:0.94}} style={s.coverShot}><View style={[s.coverCanvas,{backgroundColor:selected.background_color}]}>
     {photoUri?<Image source={{uri:photoUri}} style={s.coverImage} resizeMode="cover"/>:<View style={s.placeholder}><Text style={s.placeholderText}>YOUR PHOTO</Text></View>}
     <View style={[s.coverOverlay,{borderColor:selected.accent_color}]}><Text style={[s.coverBrand,{color:selected.accent_color}]}>DIGNIFIED MEDIA</Text><View style={[s.rule,{backgroundColor:selected.accent_color}]}/><Text style={s.coverTitle}>{selected.title}</Text><Text style={[s.coverSubtitle,{color:selected.accent_color}]}>{selected.subtitle}</Text></View>
    </View></NativeViewShot>
    <Text style={s.small}>Preview is 3:4 portrait. Save it to your phone or share it from the system share sheet.</Text>
    <View style={s.actions}><Pressable disabled={busy||!photoUri} onPress={()=>exportCover(false)} style={[s.primary,{flex:1}]}><Text style={s.primaryText}>Save cover</Text></Pressable><Pressable disabled={busy||!photoUri} onPress={()=>exportCover(true)} style={[s.secondary,{flex:1}]}><Text style={s.secondaryText}>Share cover</Text></Pressable></View>
   </>}
   {feature==="storage"&&<>
    <Text style={s.heading}>Photo Storage</Text><Text style={s.muted}>Keep delivered galleries available for longer with a storage subscription. Plans and pricing are controlled by the studio.</Text><Text style={s.section}>Available plans</Text>
    {plans.length===0?<Empty title="No storage plans published" body="The studio has not configured subscription pricing yet. Existing delivered galleries remain accessible under their current terms."/>:plans.map(p=><View key={p.id} style={s.card}><Text style={s.cardTitle}>{p.name}</Text><Text style={s.amount}>{money(p.price_kobo)} / {p.billing_interval_days} days</Text><Text style={s.muted}>{p.description||"Secure storage for your delivered photo memories."}</Text><Text style={s.small}>{bytes(p.storage_limit_bytes)} storage · {p.retention_days} days retention</Text><Pressable disabled={busy} onPress={()=>purchase("storage_subscription",p.id)} style={s.primary}><Text style={s.primaryText}>Subscribe</Text></Pressable></View>)}
    <Text style={s.section}>Your subscriptions</Text>{subscriptions.length===0?<Empty title="No active subscriptions" body="Subscriptions appear here after successful payment."/>:subscriptions.map(sub=><View key={sub.id} style={s.card}><Text style={s.cardTitle}>{sub.plan?.name||"Photo storage"}</Text><Text style={s.status}>{sub.status.toUpperCase()}</Text><Text style={s.small}>Valid until {new Date(sub.ends_at).toLocaleDateString()}</Text></View>)}
    {pending&&<Pressable disabled={busy} onPress={verify} style={s.secondary}><Text style={s.secondaryText}>I've completed payment — verify</Text></Pressable>}
   </>}
  </ScrollView>
 </View>;
}
function Empty({title,body}:{title:string;body:string}){return <View style={s.empty}><Text style={s.cardTitle}>{title}</Text><Text style={s.muted}>{body}</Text></View>;}
const s=StyleSheet.create({
 page:{flex:1,backgroundColor:"#F7F7F5"},top:{height:54,paddingHorizontal:20,flexDirection:"row",alignItems:"center",justifyContent:"space-between"},back:{color:gold,fontWeight:"700",fontSize:15},brand:{color:navy,fontWeight:"900",letterSpacing:1.5,fontSize:11},
 nav:{paddingHorizontal:16,paddingVertical:9,gap:8},navItem:{paddingHorizontal:13,paddingVertical:10,borderRadius:18,backgroundColor:"#EDEEEB"},navActive:{backgroundColor:navy},navText:{color:"#646B76",fontSize:12,fontWeight:"700"},navTextActive:{color:"#FFF"},
 body:{padding:20,paddingBottom:48},heading:{fontSize:26,fontWeight:"800",color:navy,marginTop:8},muted:{fontSize:13,color:"#747B86",lineHeight:20,marginTop:7},section:{fontSize:17,fontWeight:"800",color:navy,marginTop:25,marginBottom:10},
 balanceCard:{backgroundColor:navy,borderRadius:18,padding:20,marginTop:20},balanceLabel:{fontSize:10,color:"#D9B979",fontWeight:"800",letterSpacing:1.5},balance:{fontSize:34,fontWeight:"900",color:"#FFF",marginTop:8},coinUnit:{fontSize:12,color:"#D9B979"},balanceFoot:{fontSize:11,color:"#D5DAE2",marginTop:8},
 card:{backgroundColor:"#FFF",borderRadius:14,borderWidth:1,borderColor:"#E2E4E7",padding:15,marginTop:12},cardTitle:{fontSize:14,fontWeight:"800",color:navy},small:{fontSize:11,color:"#8B919B",marginTop:5},primary:{backgroundColor:navy,borderRadius:10,padding:13,alignItems:"center",justifyContent:"center",marginTop:13},primaryText:{color:"#FFF",fontSize:12,fontWeight:"800"},secondary:{borderWidth:1,borderColor:"#D5D9DF",borderRadius:10,padding:13,alignItems:"center",justifyContent:"center",marginTop:13},secondaryText:{color:navy,fontSize:12,fontWeight:"800"},
 ledger:{backgroundColor:"#FFF",borderBottomWidth:1,borderColor:"#ECEDEF",paddingVertical:13,flexDirection:"row",alignItems:"center"},amount:{fontSize:14,fontWeight:"900",color:navy},positive:{color:"#2D8057"},negative:{color:"#A64D4D"},empty:{padding:17,backgroundColor:"#FFF",borderRadius:13,borderWidth:1,borderColor:"#E2E4E7",marginTop:12},
 input:{backgroundColor:"#FFF",borderColor:"#DDE0E4",borderWidth:1,borderRadius:10,padding:12,color:navy,fontSize:13,marginTop:12},line:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:12},status:{fontSize:10,color:gold,fontWeight:"900",letterSpacing:1},
 templateRow:{flexDirection:"row",gap:8,marginTop:18},templateChoice:{flex:1,backgroundColor:"#FFF",borderRadius:10,padding:10,borderWidth:1,borderColor:"#E2E4E7"},templateSelected:{borderColor:gold,backgroundColor:"#FBF8F1"},
 coverShot:{alignSelf:"center",width:300,height:400,marginTop:18,overflow:"hidden"},coverCanvas:{width:300,height:400,alignItems:"center",justifyContent:"center",position:"relative"},coverImage:{width:300,height:400,position:"absolute"},placeholder:{width:300,height:400,alignItems:"center",justifyContent:"center",backgroundColor:"#D7D9DC"},placeholderText:{color:"#737985",fontWeight:"800",letterSpacing:2},coverOverlay:{position:"absolute",left:18,right:18,bottom:18,padding:17,borderWidth:1,backgroundColor:"rgba(20,30,48,0.76)",alignItems:"center"},coverBrand:{fontSize:9,fontWeight:"900",letterSpacing:2},rule:{height:1,width:48,marginVertical:10},coverTitle:{fontSize:24,fontWeight:"900",color:"#FFF",textAlign:"center"},coverSubtitle:{fontSize:12,marginTop:6,fontWeight:"600"},actions:{flexDirection:"row",gap:10,marginTop:12}
});
