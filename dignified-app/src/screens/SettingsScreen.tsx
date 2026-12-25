import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Modal, Pressable, SafeAreaView, ScrollView, StyleSheet, Switch, Text, TextInput, View } from "react-native";
import Constants from "expo-constants";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { checkDignifiedMediaUpdate } from "../updates/appUpdates";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { registerStudioPushDevice, unregisterStudioPushDevice } from "../notifications/pushRegistration";
import { theme } from "@dignified/shared/theme";
import { useAuth } from "../auth/AuthProvider";

const C = theme.colors;
type Props = { onBack: () => void };
type Preferences = Record<string, boolean | string>;
type Row = { name: string; desc: string; kind?: "toggle" | "action" };
const groups: { title: string; rows: Row[] }[] = [
  { title: "ACCOUNT", rows: [
    {name:"Personal information",desc:"Review the details linked to your account",kind:"action"},
    {name:"Email address",desc:"Change your sign-in email",kind:"action"},
    {name:"Phone number",desc:"Add or update your contact number",kind:"action"},
    {name:"Change password",desc:"Update your account password securely",kind:"action"},
    {name:"Connected Google account",desc:"Review linked sign-in providers",kind:"action"},
    {name:"Account verification",desc:"Check your email and account verification status",kind:"action"}
  ]},
  { title: "APP PREFERENCES", rows: [
    {name:"Appearance and theme",desc:"Use the light or dark appearance"},
    {name:"Language and region",desc:"Choose your display language and region",kind:"action"},
    {name:"Reduce motion",desc:"Limit non-essential animation"},
    {name:"Larger text",desc:"Prefer larger text throughout the app"},
    {name:"High contrast",desc:"Increase contrast for improved readability"},
    {name:"Media and data usage",desc:"Manage media loading and data use",kind:"action"},
    {name:"Content preferences",desc:"Choose the content you want to see"},
    {name:"Auto-play videos",desc:"Play videos automatically when available"},
    {name:"Download preferences",desc:"Prefer Wi-Fi for automatic downloads"}
  ]},
  { title: "LEARNING & TDI", rows: [
    {name:"Course announcements",desc:"Updates from The Dignified Institute"},
    {name:"Lesson reminders",desc:"Reminders for upcoming lessons and learning activities"},
    {name:"Enrollment and progress updates",desc:"Changes to your enrolments and learning progress"},
    {name:"Certificates and completion",desc:"When course completion or certificates are available"}
  ]},
  { title: "NOTIFICATIONS", rows: [
    {name:"New messages",desc:"Messages and conversation requests"},
    {name:"Push notifications",desc:"Receive alerts on this device when the app is closed"},
    {name:"Comments and replies",desc:"Replies to your comments and posts"},
    {name:"Likes and reactions",desc:"Reactions to your content"},
    {name:"Mentions",desc:"When someone mentions your account"},
    {name:"Booking updates",desc:"Booking requests, confirmations and reminders"},
    {name:"Storage renewal reminders",desc:"Remind me before my private photo storage plan expires"},
    {name:"Occasion reminders",desc:"Opt in to reminders for birthdays and anniversaries"},
    {name:"Notification inbox",desc:"View important studio updates and reminders",kind:"action"},
    {name:"Add occasion reminder",desc:"Save a birthday, wedding anniversary or milestone",kind:"action"},
    {name:"Manage occasion reminders",desc:"Review your saved occasion dates",kind:"action"},
    {name:"Gallery uploads",desc:"When new photos are delivered"},
    {name:"New posts and media",desc:"New studio posts, stories and media"},
    {name:"Payment updates",desc:"Receipts, deposits and payment status"},
    {name:"Promotions and announcements",desc:"Offers and studio announcements"},
    {name:"Account and security alerts",desc:"Important account and sign-in notices"},
    {name:"Important service updates",desc:"Changes that affect your Dignified Media experience"},
    {name:"Quiet hours enabled",desc:"Pause non-urgent notifications during your quiet hours"},
    {name:"Notification schedule",desc:"Choose when quiet hours begin and end",kind:"action"}
  ]},
  { title: "PRIVACY & SECURITY", rows: [
    {name:"Profile visibility",desc:"Control profile visibility"},
    {name:"Privacy controls",desc:"Review sharing and account privacy"},
    {name:"Blocked users",desc:"Manage accounts you have blocked",kind:"action"},
    {name:"Muted users",desc:"Manage accounts you have muted",kind:"action"},
    {name:"Login alerts",desc:"Receive alerts for new sign-ins"},
    {name:"Devices and active sessions",desc:"Review and revoke other signed-in sessions",kind:"action"},
    {name:"Two-factor authentication",desc:"Review additional sign-in protection",kind:"action"},
    {name:"Download my data",desc:"Request a copy of your account information",kind:"action"},
    {name:"Deactivate or delete account",desc:"Request account closure securely",kind:"action"}
  ]},
  { title: "HELP & SUPPORT", rows: [
    {name:"Help centre and FAQs",desc:"Answers to common questions",kind:"action"},
    {name:"Contact support",desc:"Speak with the Dignified Media team",kind:"action"},
    {name:"Report a problem",desc:"Tell us about an issue",kind:"action"},
    {name:"Send feedback",desc:"Share an idea to improve the app",kind:"action"}
  ]},
  { title: "ABOUT DIGNIFIED MEDIA", rows: [
    {name:"About Dignified Media",desc:"Our studio and services",kind:"action"},
    {name:"Terms and conditions",desc:"Read the terms that apply to your account",kind:"action"},
    {name:"Privacy policy",desc:"How account information is handled",kind:"action"},
    {name:"Check for updates",desc:"Check for an available app update",kind:"action"},
    {name:"App version",desc:"Installed application version",kind:"action"}
  ]}
];

const defaults: Preferences = {
  "Appearance and theme":"light", "Reduce motion":false, "Larger text":false, "High contrast":false, "Content preferences":true,
  "Auto-play videos":false, "Download preferences":"wifi",
  "New messages":true,"Push notifications":false,"Comments and replies":true,"Likes and reactions":true,"Mentions":true,
  "Course announcements":true,"Lesson reminders":true,"Enrollment and progress updates":true,"Certificates and completion":true,
  "Booking updates":true,"Gallery uploads":true,"Storage renewal reminders":true,"Occasion reminders":false,"Payment updates":true,
  "Promotions and announcements":false,"New posts and media":true,"Account and security alerts":true,
  "Important service updates":true,"Quiet hours enabled":false,"Profile visibility":"private",
  "Login alerts":true, "Quiet hours start":"22:00", "Quiet hours end":"07:00"
};

export function SettingsScreen({ onBack }: Props) {
  const { user } = useAuth();
  const [prefs,setPrefs] = useState<Preferences>(defaults);
  const [expanded,setExpanded] = useState("ACCOUNT");
  const [busy,setBusy] = useState(false);
  const [modal,setModal] = useState<{title:string;field:string;secure?:boolean}|null>(null);
  const [value,setValue] = useState("");
  const [endValue,setEndValue] = useState("");
  const [currentPassword,setCurrentPassword] = useState("");
  const [saving,setSaving] = useState(false);
  const version = Constants.expoConfig?.version ?? "Unavailable";
  const googleLinked = useMemo(()=>!!user?.identities?.some(i=>i.provider==="google"),[user]);

  useEffect(()=>{
    let active=true;
    const loadPreferences=async()=>{
      try {
        const local=await AsyncStorage.getItem(`dignified.settings.v1:${user?.id??"guest"}`);
        const localPrefs=local?JSON.parse(local) as Preferences:{};
        const remote=user?.user_metadata?.dignified_settings;
        let serverNotifications: Preferences = {};
        if(user) {
          const {data}=await getSupabaseClient().from("studio_notification_preferences")
            .select("message_updates,payment_updates,push_enabled,booking_reminders,gallery_updates,storage_renewal_reminders,occasion_reminders,marketing_messages,course_announcements,lesson_reminders,enrollment_progress_updates,course_completion_updates")
            .eq("user_id",user.id).maybeSingle();
          if(data) serverNotifications = {
            "New messages":data.message_updates,
            "Payment updates":data.payment_updates,
            "Push notifications":data.push_enabled,
            "Booking updates":data.booking_reminders,
            "Gallery uploads":data.gallery_updates,
            "Storage renewal reminders":data.storage_renewal_reminders,
            "Occasion reminders":data.occasion_reminders,
            "Promotions and announcements":data.marketing_messages,
            "Course announcements":data.course_announcements,
            "Lesson reminders":data.lesson_reminders,
            "Enrollment and progress updates":data.enrollment_progress_updates,
            "Certificates and completion":data.course_completion_updates
          };
        }
        if(active) setPrefs({...defaults,...localPrefs,...(remote&&typeof remote==="object"?remote:{}),...serverNotifications});
      } catch {
        const remote=user?.user_metadata?.dignified_settings;
        if(active&&remote&&typeof remote==="object") setPrefs({...defaults,...remote});
      }
    };
    void loadPreferences();
    return ()=>{active=false;};
  },[user?.id,user?.user_metadata?.dignified_settings]);

  async function savePreference(key:string,next:boolean|string) {
    const previous=prefs[key];
    const nextPrefs={...prefs,[key]:next};
    setPrefs(nextPrefs);
    setSaving(true);
    try {
      await AsyncStorage.setItem(`dignified.settings.v1:${user?.id??"guest"}`,JSON.stringify(nextPrefs));
      if(user) {
        const supabase=getSupabaseClient();
        const {error}=await supabase.auth.updateUser({data:{dignified_settings:nextPrefs}});
        if(error) throw error;
        const notificationFields:Record<string,boolean>={
          "New messages":nextPrefs["New messages"]===true,
          "Payment updates":nextPrefs["Payment updates"]===true,
          "Push notifications":nextPrefs["Push notifications"]===true,
          "Booking updates":nextPrefs["Booking updates"]===true,
          "Gallery uploads":nextPrefs["Gallery uploads"]===true,
          "Storage renewal reminders":nextPrefs["Storage renewal reminders"]===true,
          "Occasion reminders":nextPrefs["Occasion reminders"]===true,
          "Promotions and announcements":nextPrefs["Promotions and announcements"]===true,
          "Course announcements":nextPrefs["Course announcements"]===true,
          "Lesson reminders":nextPrefs["Lesson reminders"]===true,
          "Enrollment and progress updates":nextPrefs["Enrollment and progress updates"]===true,
          "Certificates and completion":nextPrefs["Certificates and completion"]===true
        };
        if(Object.prototype.hasOwnProperty.call(notificationFields,key)) {
          const {error:preferenceError}=await supabase.from("studio_notification_preferences").upsert({
            user_id:user.id,
            message_updates:notificationFields["New messages"],
            payment_updates:notificationFields["Payment updates"],
            push_enabled:notificationFields["Push notifications"],
            booking_reminders:notificationFields["Booking updates"],
            gallery_updates:notificationFields["Gallery uploads"],
            storage_renewal_reminders:notificationFields["Storage renewal reminders"],
            occasion_reminders:notificationFields["Occasion reminders"],
            marketing_messages:notificationFields["Promotions and announcements"],
            course_announcements:notificationFields["Course announcements"],
            lesson_reminders:notificationFields["Lesson reminders"],
            enrollment_progress_updates:notificationFields["Enrollment and progress updates"],
            course_completion_updates:notificationFields["Certificates and completion"]
          },{onConflict:"user_id"});
          if(preferenceError) throw preferenceError;
          if(key==="Push notifications") {
            if(next===true) {
              const registration=await registerStudioPushDevice(user.id);
              if(!registration.enabled) {
                await supabase.from("studio_notification_preferences").update({push_enabled:false}).eq("user_id",user.id);
                setPrefs(current=>({...current,"Push notifications":false}));
                throw new Error(registration.reason || "Push notifications could not be enabled.");
              }
            } else {
              await unregisterStudioPushDevice(user.id).catch(()=>{});
            }
          }
        }
      }
    } catch(e) {
      setPrefs(v=>({...v,[key]:previous??false}));
      try {
        const rollback={...nextPrefs,[key]:previous??false};
        await AsyncStorage.setItem(`dignified.settings.v1:${user?.id??"guest"}`,JSON.stringify(rollback));
      } catch {}
      Alert.alert("Preference not saved",e instanceof Error?e.message:"Please try again.");
    } finally {setSaving(false);}
  }

  function openInput(title:string,field:string,secure=false) {
    setValue("");setEndValue("");setCurrentPassword("");setModal({title,field,secure});
  }

  async function submitInput() {
    if(!modal||!value.trim()) return;
    const supabase=getSupabaseClient();setBusy(true);
    try {
      if(modal.field==="occasion") {
        if(!/^\d{4}-\d{2}-\d{2}$/.test(endValue.trim())||Number.isNaN(Date.parse(`${endValue.trim()}T12:00:00Z`))||new Date(`${endValue.trim()}T12:00:00Z`).toISOString().slice(0,10)!==endValue.trim()) throw new Error("Enter the occasion date as YYYY-MM-DD.");
        if(!user) throw new Error("Sign in to save an occasion reminder.");
        const {error}=await supabase.from("studio_occasion_reminders").insert({user_id:user.id,occasion_type:"other",title:value.trim(),occasion_date:endValue.trim(),repeat_annually:true,reminder_days_before:7});
        if(error) throw error;
        setModal(null);Alert.alert("Occasion saved","We will remind you seven days before this date when occasion reminders are enabled.");
      } else if(modal.field==="quiet-hours") {
        const validTime=(v:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
        if(!validTime(value.trim())||!validTime(endValue.trim())) throw new Error("Enter both times in 24-hour HH:MM format, for example 22:00 and 07:00.");
        const nextPrefs={...prefs,"Quiet hours enabled":true,"Quiet hours start":value.trim(),"Quiet hours end":endValue.trim()};
        const {error}=await supabase.auth.updateUser({data:{dignified_settings:nextPrefs}});if(error)throw error;
        setPrefs(nextPrefs);Alert.alert("Quiet hours saved",`Non-urgent notifications will be paused from ${value.trim()} to ${endValue.trim()}. Push delivery must enforce this schedule before it affects notifications.`);
      } else if(modal.field==="email") {
        const {error}=await supabase.auth.updateUser({email:value.trim()});if(error)throw error;
        Alert.alert("Confirm your new email","Supabase has sent a confirmation message if email-change confirmation is enabled.");
      } else if(modal.field==="phone") {
        const {error}=await supabase.auth.updateUser({phone:value.trim()});if(error)throw error;
        Alert.alert("Verify your phone","Complete the SMS verification flow to finish changing your phone number.");
      } else if(modal.field==="password") {
        if(value.length<8) throw new Error("Use at least 8 characters for your new password.");
        if(!user?.email||!currentPassword) throw new Error("Enter your current password to re-authenticate before changing it.");
        const reauth=await supabase.auth.signInWithPassword({email:user.email,password:currentPassword});if(reauth.error)throw reauth.error;
        const {error}=await supabase.auth.updateUser({password:value});if(error)throw error;
        Alert.alert("Password updated","Your password has been changed.");
      } else if(modal.field==="name") {
        const {error}=await supabase.auth.updateUser({data:{display_name:value.trim()}});if(error)throw error;
        Alert.alert("Profile updated","Your display name has been saved.");
      }
      setModal(null);
    } catch(e) { Alert.alert("Could not update account",e instanceof Error?e.message:"Please try again."); }
    finally {setBusy(false);}
  }

  async function action(name:string) {
    const supabase=getSupabaseClient();
    if(name==="Personal information") {
      Alert.alert("Personal information", "Name: "+(user?.user_metadata?.display_name||user?.user_metadata?.full_name||"Not set")+"\nEmail: "+(user?.email||"Not available")+"\nPhone: "+(user?.phone||"Not set"),[
        {text:"Edit name",onPress:()=>openInput("Update display name","name")},
        {text:"Close",style:"cancel"}
      ]);
    } else if(name==="Email address") openInput("Change email address","email");
    else if(name==="Phone number") openInput("Update phone number","phone");
    else if(name==="Change password") openInput("Set a new password","password",true);
    else if(name==="Appearance and theme") {
      const next=prefs[name]==="dark"?"light":"dark";
      await savePreference(name,next);
      Alert.alert("Appearance preference saved","Your preferred theme is saved. Applying it throughout the app requires the shared theme provider.");
    } else if(name==="Profile visibility") {
      const next=prefs[name]==="private"?"public":"private";
      await savePreference(name,next);
      Alert.alert("Profile visibility","Saved as "+next+". Enforcing this preference also requires profile and data access policy integration.");
    } else if(name==="Download preferences") {
      const next=prefs[name]==="wifi"?"any-network":"wifi";
      await savePreference(name,next);
      Alert.alert("Download preference saved",next==="wifi"?"Prefer Wi-Fi for automatic downloads.":"Allow downloads on any network.");
    } else if(name==="Notification schedule") {
      openInput("Set notification quiet hours","quiet-hours");
    } else if(name==="Privacy controls") {
      Alert.alert("Privacy controls","Profile visibility is saved in your account preferences. Blocking, muting, and profile access enforcement require server-side privacy services and database policies, which are not connected yet.");
    } else if(name==="Language and region"||name==="Media and data usage") {
      Alert.alert(name,"App-wide localization and media delivery controls still need integration.");
    } else if(name==="Connected Google account") {
      Alert.alert("Connected Google account",googleLinked?"A Google identity is linked to this account.":"No Google identity is currently linked.",[{text:"OK"}]);
    } else if(name==="Account verification") {
      Alert.alert("Account verification",user?.email_confirmed_at?"Your email address is verified.":"Your email address has not been confirmed yet.");
    } else if(name==="Devices and active sessions") {
      Alert.alert("Active sessions","Supabase does not expose a complete device/session inventory to this mobile client. You can revoke other sessions now.",[
        {text:"Cancel",style:"cancel"},
        {text:"Sign out other sessions",style:"destructive",onPress:async()=>{const {error}=await supabase.auth.signOut({scope:"others"});if(error)Alert.alert("Could not revoke sessions",error.message);else Alert.alert("Sessions revoked","Other sessions have been signed out.");}}
      ]);
    } else if(name==="Two-factor authentication") {
      const {data,error}=await supabase.auth.mfa.listFactors();
      if(error) Alert.alert("Two-factor authentication",error.message);
      else Alert.alert("Two-factor authentication",data.totp?.some(f=>f.status==="verified")?"A verified authenticator factor is enabled.":"No verified authenticator factor is enabled. Enrollment needs the secure verification step before it can be activated.");
    } else if(name==="Add occasion reminder") {
      openInput("Add an occasion reminder","occasion");
    } else if(name==="Manage occasion reminders") {
      if(!user) {Alert.alert("Sign in required","Sign in to manage occasion reminders.");return;}
      const {data,error}=await getSupabaseClient().from("studio_occasion_reminders").select("id,title,occasion_date,active").eq("user_id",user.id).order("occasion_date",{ascending:true}).limit(30);
      if(error) Alert.alert("Occasion reminders",error.message);
      else if(!data?.length) Alert.alert("No occasions saved","Add a birthday, anniversary or milestone to get started.");
      else Alert.alert("Saved occasions",data.map(item=>`${item.active?"":"(Paused) "}${item.title} · ${item.occasion_date}`).join("\n"));
    } else if(name==="Notification inbox") {
      if(!user) {Alert.alert("Sign in required","Sign in to view your studio notifications.");return;}
      const {data,error}=await getSupabaseClient().from("studio_notifications").select("id,title,body,created_at,read_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(20);
      if(error) Alert.alert("Notifications",error.message);
      else if(!data?.length) Alert.alert("You are all caught up","New booking and storage reminders will appear here.");
      else { await Promise.all(data.filter(n=>!n.read_at).map(n=>getSupabaseClient().rpc("mark_studio_notification_read",{p_notification_id:n.id}))); Alert.alert("Studio notifications",data.map(n=>`${n.read_at?"":"• "}${n.title}\n${n.body}`).join("\n\n")); }
    } else if(name==="Download my data") {
      Alert.alert("Data export","A complete export must be generated by a server-side endpoint so private records can be collected safely. This export endpoint is not configured yet.");
    } else if(name==="Deactivate or delete account") {
      Alert.alert("Account closure","Account deletion requires a server-side request that verifies the current user and recent authentication. No deletion will be attempted from the public app.",[{text:"Cancel",style:"cancel"},{text:"Contact support",onPress:()=>Alert.alert("Contact support","The verified support contact has not been configured in this build.")}]);
    } else if(name==="Blocked users"||name==="Muted users") {
      Alert.alert(name,"The account-management interface is not connected to a blocked/muted-users service yet.");
    } else if(name==="Help centre and FAQs"||name==="Contact support"||name==="Report a problem"||name==="Send feedback") Alert.alert(name,"The verified help centre or support contact has not been configured in this build.");
    else if(name==="Terms and conditions"||name==="Privacy policy"||name==="About Dignified Media") Alert.alert(name,"The official "+name.toLowerCase()+" destination has not yet been configured in the app.");
    else if(name==="Check for updates") {
      void checkDignifiedMediaUpdate(version);
    } else if(name==="App version") Alert.alert("App version",version);
  }

  function logout() {
    Alert.alert("Log out","Sign out of your Dignified Media account on this device?",[
      {text:"Cancel",style:"cancel"},
      {text:"Log out",style:"destructive",onPress:async()=>{if(user)await unregisterStudioPushDevice(user.id).catch(()=>{});const {error}=await getSupabaseClient().auth.signOut();if(error)Alert.alert("Unable to log out",error.message);}}
    ]);
  }

  return <SafeAreaView style={s.page}>
    <View style={s.header}><Pressable onPress={onBack}><Text style={s.back}>‹  BACK</Text></Pressable><Text style={s.title}>Settings</Text><Text style={s.sub}>Manage your Dignified Media experience</Text></View>
    <ScrollView contentContainerStyle={s.body}>
      <View style={s.account}><View style={s.avatar}><Text style={s.avatarText}>DM</Text></View><View style={{flex:1}}><Text style={s.accountTitle}>{user?.user_metadata?.display_name||"Dignified Media"}</Text><Text style={s.accountSub}>{user?.email||"Guest account"}</Text></View></View>
      {groups.map(group=><View key={group.title} style={s.group}>
        <Pressable style={s.groupHead} onPress={()=>setExpanded(v=>v===group.title?"":group.title)}><View><Text style={s.groupTitle}>{group.title}</Text><Text style={s.groupHint}>{group.rows.length} settings</Text></View><Text style={s.chevron}>{expanded===group.title?"−":"＋"}</Text></Pressable>
        {expanded===group.title&&group.rows.map(row=>{
          const isToggle=row.kind!=="action" && typeof prefs[row.name]==="boolean";
          return <View key={row.name} style={s.row}>
            <Pressable style={{flex:1}} onPress={()=>isToggle?void savePreference(row.name,!prefs[row.name]):void action(row.name)}>
              <Text style={s.rowTitle}>{row.name}</Text><Text style={s.muted}>{row.name==="App version"?"Installed version "+version:row.desc}</Text>
            </Pressable>
            {isToggle?<Switch value={!!prefs[row.name]} onValueChange={v=>void savePreference(row.name,v)} disabled={saving} trackColor={{false:"#D8DCE3",true:C.gold}} thumbColor={C.white}/>:<Pressable onPress={()=>void action(row.name)}><Text style={s.chevron}>›</Text></Pressable>}
          </View>;
        })}
      </View>)}
      <Pressable onPress={logout} style={s.logout}><Text style={s.logoutText}>Log out</Text></Pressable>
      <Text style={s.footer}>DIGNIFIED MEDIA STUDIOS · YOUR MOMENTS, BEAUTIFULLY KEPT</Text>
    </ScrollView>
    <Modal transparent visible={!!modal} animationType="fade" onRequestClose={()=>setModal(null)}>
      <View style={s.modalShade}><View style={s.modalCard}><Text style={s.modalTitle}>{modal?.title}</Text><>{modal?.field==="password"&&<TextInput value={currentPassword} onChangeText={setCurrentPassword} placeholder="Current password" secureTextEntry style={[s.input,{marginBottom:10}]}/>}<TextInput value={value} onChangeText={setValue} placeholder={modal?.field==="quiet-hours"?"Start time (24-hour HH:MM)":modal?.field==="occasion"?"Occasion name":modal?.field==="password"?"New password":modal?.field==="email"?"New email address":modal?.field==="phone"?"Phone number":"Display name"} secureTextEntry={!!modal?.secure} autoCapitalize={modal?.field==="email"?"none":"sentences"} keyboardType={modal?.field==="email"?"email-address":modal?.field==="phone"||modal?.field==="quiet-hours"?"numbers-and-punctuation":"default"} style={s.input}/>{(modal?.field==="quiet-hours"||modal?.field==="occasion")&&<TextInput value={endValue} onChangeText={setEndValue} placeholder={modal?.field==="occasion"?"Occasion date (YYYY-MM-DD)":"End time (24-hour HH:MM)"} keyboardType="numbers-and-punctuation" style={[s.input,{marginTop:10}]}/>}</><View style={s.modalActions}><Pressable onPress={()=>setModal(null)} style={s.cancel}><Text style={s.cancelText}>Cancel</Text></Pressable><Pressable onPress={()=>void submitInput()} disabled={busy||!value.trim()||(modal?.field==="password"&&!currentPassword.trim())} style={s.confirm}>{busy?<ActivityIndicator color="#FFF"/>:<Text style={s.confirmText}>Save</Text>}</Pressable></View></View></View>
    </Modal>
  </SafeAreaView>;
}

const s=StyleSheet.create({
 page:{flex:1,backgroundColor:C.canvas},header:{paddingHorizontal:22,paddingTop:16,paddingBottom:18,borderBottomWidth:1,borderBottomColor:C.border},back:{fontSize:11,fontWeight:"800",letterSpacing:1.5,color:C.gold},title:{fontSize:30,fontWeight:"700",color:C.navy,marginTop:12},sub:{fontSize:13,color:C.muted,marginTop:4},body:{padding:18,paddingBottom:44},account:{backgroundColor:C.navy,borderRadius:16,padding:17,flexDirection:"row",alignItems:"center",marginBottom:18},avatar:{width:46,height:46,borderRadius:23,backgroundColor:C.gold,alignItems:"center",justifyContent:"center",marginRight:13},avatarText:{color:C.navy,fontWeight:"900"},accountTitle:{color:C.white,fontSize:15,fontWeight:"800"},accountSub:{color:"#D9DFE8",fontSize:11,marginTop:4},group:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:15,marginBottom:13,overflow:"hidden"},groupHead:{paddingHorizontal:16,paddingVertical:14,flexDirection:"row",justifyContent:"space-between",alignItems:"center",backgroundColor:"#FAFAF8"},groupTitle:{fontSize:10,fontWeight:"900",letterSpacing:1.4,color:C.gold},groupHint:{fontSize:10,color:C.muted,marginTop:4},chevron:{fontSize:22,color:C.gold,paddingHorizontal:4},row:{paddingHorizontal:16,paddingVertical:13,borderTopWidth:1,borderTopColor:C.border,flexDirection:"row",alignItems:"center",gap:10},rowTitle:{fontSize:13,fontWeight:"700",color:C.navy},muted:{color:C.muted,fontSize:11,lineHeight:16,marginTop:4},logout:{borderWidth:1,borderColor:"#E6CACA",borderRadius:12,padding:15,alignItems:"center",marginTop:6},logoutText:{color:"#A33B3B",fontWeight:"800"},footer:{textAlign:"center",fontSize:9,letterSpacing:1.1,color:C.muted,marginTop:24},modalShade:{flex:1,backgroundColor:"rgba(10,18,30,0.55)",justifyContent:"center",padding:22},modalCard:{backgroundColor:C.white,borderRadius:18,padding:20},modalTitle:{fontSize:18,fontWeight:"800",color:C.navy,marginBottom:16},input:{borderWidth:1,borderColor:C.border,borderRadius:11,paddingHorizontal:13,paddingVertical:13,color:C.navy,fontSize:14},modalActions:{flexDirection:"row",justifyContent:"flex-end",gap:10,marginTop:16},cancel:{padding:12},cancelText:{color:C.muted,fontWeight:"700"},confirm:{backgroundColor:C.navy,borderRadius:10,paddingHorizontal:20,paddingVertical:12,minWidth:82,alignItems:"center"},confirmText:{color:"#FFF",fontWeight:"800"}
});
