"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { StaffAuthGate } from "../components/StaffAuthGate";

type StaffRole = "owner" | "manager" | "photographer" | "editor" | "support_agent" | "moderator" | "finance";
type NotificationType = "booking" | "payment" | "message" | "announcement";
type StaffNotification = {
  id: string; user_id: string; notification_type: NotificationType; title: string; body: string;
  action_path: string | null; reference_id: string | null; dedupe_key: string; read_at: string | null; created_at: string;
};

const allowedRoles: StaffRole[] = ["owner","manager","photographer","editor","support_agent","moderator","finance"];
const roleLabels: Record<StaffRole,string> = {
  owner:"Owner",manager:"Super Admin",photographer:"Photographer",editor:"Photo Editor",
  support_agent:"Customer Support",moderator:"Feed Moderator",finance:"Finance"
};
const filters: Array<{id:"all"|"unread"|NotificationType;label:string}> = [
  {id:"all",label:"All alerts"},{id:"unread",label:"Unread"},{id:"booking",label:"Bookings"},
  {id:"message",label:"Messages"},{id:"payment",label:"Payments"},{id:"announcement",label:"Announcements"}
];
const typeLabels: Record<NotificationType,string> = {
  booking:"Booking",payment:"Payment",message:"Customer message",announcement:"Announcement"
};
const typeIcons: Record<NotificationType,string> = {booking:"▦",payment:"₦",message:"✉",announcement:"✦"};

export default function NotificationsPage() {
  const supabase = useMemo<SupabaseClient|null>(() => {
    const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url&&key ? createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:"pkce"}}) : null;
  },[]);
  const [userId,setUserId]=useState("");
  const [role,setRole]=useState<StaffRole|null>(null);
  const [items,setItems]=useState<StaffNotification[]>([]);
  const [filter,setFilter]=useState<"all"|"unread"|NotificationType>("all");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [updatedAt,setUpdatedAt]=useState("");

  const load=useCallback(async()=>{
    if(!supabase){setError("Admin Supabase configuration is missing.");setLoading(false);return;}
    setLoading(true);setError("");
    const {data:userResult,error:userError}=await supabase.auth.getUser();
    if(userError||!userResult.user){setItems([]);setUserId("");setRole(null);setError(userError?.message||"Sign in again to view studio notifications.");setLoading(false);return;}
    const currentUserId=userResult.user.id;setUserId(currentUserId);
    const {data:memberships,error:membershipError}=await supabase.from("staff_memberships").select("role")
      .eq("user_id",currentUserId).eq("brand","studio").in("role",allowedRoles);
    if(membershipError){setError(membershipError.message);setLoading(false);return;}
    const selectedRole=(["owner","manager","support_agent","photographer","editor","moderator","finance"] as StaffRole[])
      .find(candidate=>(memberships??[]).some(item=>item.role===candidate))??null;
    if(!selectedRole){setRole(null);setError("No active Dignified Media staff membership was found.");setLoading(false);return;}
    setRole(selectedRole);
    const {data,error:notificationError}=await supabase.from("studio_staff_notifications")
      .select("id,user_id,notification_type,title,body,action_path,reference_id,dedupe_key,read_at,created_at")
      .eq("user_id",currentUserId).order("created_at",{ascending:false}).limit(100);
    if(notificationError){
      setError(notificationError.message.includes("studio_staff_notifications")
        ? "The staff notification migration has not been applied to this database yet."
        : notificationError.message);
      setItems([]);
    }else setItems((data??[]) as StaffNotification[]);
    setUpdatedAt(new Date().toLocaleString("en-NG",{dateStyle:"medium",timeStyle:"short"}));
    setLoading(false);
  },[supabase]);

  useEffect(()=>{
    if(!supabase)return;
    void supabase.auth.getSession().then(({data})=>setUserId(data.session?.user.id??""));
    const {data}=supabase.auth.onAuthStateChange((_event,session)=>setUserId(session?.user.id??""));
    return ()=>data.subscription.unsubscribe();
  },[supabase]);
  useEffect(()=>{if(userId)void load();},[userId,load]);
  useEffect(()=>{
    if(!userId)return;
    const timer=window.setInterval(()=>{void load();},30000);
    return ()=>window.clearInterval(timer);
  },[userId,load]);

  const markRead=async(id:string)=>{
    if(!supabase||!userId)return;
    const timestamp=new Date().toISOString();
    const {error:updateError}=await supabase.from("studio_staff_notifications").update({read_at:timestamp}).eq("id",id).eq("user_id",userId);
    if(updateError){setError(updateError.message);return;}
    setItems(current=>current.map(item=>item.id===id?{...item,read_at:timestamp}:item));
  };
  const markAllRead=async()=>{
    if(!supabase||!userId)return;
    setBusy(true);setError("");
    const timestamp=new Date().toISOString();
    const {error:updateError}=await supabase.from("studio_staff_notifications").update({read_at:timestamp}).eq("user_id",userId).is("read_at",null);
    if(updateError)setError(updateError.message);
    else setItems(current=>current.map(item=>item.read_at?item:{...item,read_at:timestamp}));
    setBusy(false);
  };

  const unreadCount=items.filter(item=>!item.read_at).length;
  const visibleItems=items.filter(item=>filter==="unread"?!item.read_at:filter==="all"||item.notification_type===filter);

  return <StaffAuthGate brand="studio" allowedRoles={allowedRoles}>
    <main style={{minHeight:"100vh",background:"#F5F6F8",color:"#172033",fontFamily:"Inter,system-ui,sans-serif",display:"grid",gridTemplateColumns:"230px minmax(0,1fr)"}}>
      <aside style={{background:"#101D35",color:"#FFFFFF",padding:"28px 22px",display:"flex",flexDirection:"column",gap:15}}>
        <a href="/" style={{color:"#D7B66D",letterSpacing:3,fontWeight:900,textDecoration:"none"}}>DIGNIFIED MEDIA</a>
        <p style={{color:"#B8C0CE",fontSize:10,letterSpacing:2,margin:"0 0 25px"}}>STAFF WORKSPACE</p>
        <a href="/" style={navStyle}>Dashboard</a>
        <a href="/notifications" style={{...navStyle,color:"#D7B66D",fontWeight:900}}>Notifications {unreadCount>0?"("+unreadCount+")":""}</a>
        {role&&["owner","manager","support_agent"].includes(role)?<a href="/chats" style={navStyle}>Customer chats</a>:null}
        {role&&["owner","manager","photographer","editor","support_agent"].includes(role)?<a href="/orders" style={navStyle}>Orders & bookings</a>:null}
        {role&&["owner","manager","moderator"].includes(role)?<a href="/feed" style={navStyle}>Feed & publishing</a>:null}
        {role&&["owner","manager","finance"].includes(role)?<a href="/finance" style={navStyle}>Finance</a>:null}
        {role&&["owner","manager"].includes(role)?<a href="/team" style={navStyle}>Team & access</a>:null}
        {role&&["owner","manager"].includes(role)?<a href="/settings" style={navStyle}>Settings</a>:null}
        <div style={{flex:1}}/>
        <p style={{color:"#8F9AAF",fontSize:10,lineHeight:1.6}}>Private studio alerts. Each staff member sees only their own notifications.</p>
      </aside>
      <section style={{padding:"38px clamp(18px,4vw,54px)",minWidth:0}}>
        <div style={{display:"flex",justifyContent:"space-between",gap:18,alignItems:"start",flexWrap:"wrap"}}>
          <div>
            <p style={{color:"#92743C",letterSpacing:2,fontSize:10,fontWeight:900}}>DIGNIFIED MEDIA STUDIOS · STAFF INBOX</p>
            <h1 style={{margin:"8px 0",font:"40px Georgia,serif",color:"#101D35"}}>Notifications</h1>
            <p style={{color:"#747B89",fontSize:13,lineHeight:1.6,maxWidth:680}}>Booking, payment, customer-message and announcement activity for your studio role.</p>
          </div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            <button type="button" onClick={()=>void load()} disabled={loading} style={buttonStyle}>{loading?"Refreshing…":"Refresh"}</button>
            <button type="button" onClick={()=>void markAllRead()} disabled={busy||unreadCount===0} style={{...buttonStyle,background:"#F1F2F4",color:"#172033"}}>{busy?"Updating…":"Mark all read"}</button>
          </div>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",margin:"18px 0 24px"}}>
          {role?<span style={{background:"#F7F0E1",color:"#80612A",borderRadius:30,padding:"7px 11px",fontSize:10,fontWeight:900,letterSpacing:1}}>{roleLabels[role].toUpperCase()}</span>:null}
          <span style={{color:"#747B89",fontSize:11}}>{updatedAt?"Updated "+updatedAt:"Loading current studio alerts…"}</span>
          <span style={{color:"#747B89",fontSize:11}}>{items.length} recent · {unreadCount} unread</span>
        </div>
        {error?<p role="status" style={{background:"#FFF7E8",border:"1px solid #EAD9B5",color:"#765E2E",borderRadius:10,padding:12,fontSize:12,lineHeight:1.6}}>{error}</p>:null}
        <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:16}}>
          {filters.map(option=>{
            const active=filter===option.id;
            return <button key={option.id} type="button" onClick={()=>setFilter(option.id)} style={{border:active?"1px solid #101D35":"1px solid #E2E5EA",borderRadius:24,background:active?"#101D35":"#FFFFFF",color:active?"#FFFFFF":"#536071",padding:"9px 13px",fontWeight:800,fontSize:11,cursor:"pointer"}}>{option.label}</button>;
          })}
        </div>
        <section style={{display:"grid",gap:10}}>
          {loading&&items.length===0?<article style={cardStyle}>Loading studio notifications…</article>
            :visibleItems.length===0?<article style={cardStyle}><h2 style={{margin:"0 0 6px",color:"#101D35",font:"23px Georgia,serif"}}>You're all caught up</h2><p style={{margin:0,color:"#747B89",fontSize:13}}>New studio activity will appear here automatically.</p></article>
            :visibleItems.map(item=><article key={item.id} style={{...cardStyle,borderColor:item.read_at?"#E2E5EA":"#D7B66D",background:item.read_at?"#FFFFFF":"#FFFCF5"}}>
              <div style={{display:"flex",gap:13,alignItems:"start"}}>
                <span aria-hidden="true" style={{display:"grid",placeItems:"center",flex:"0 0 38px",width:38,height:38,borderRadius:12,background:"#F3EFE5",color:"#92743C",fontSize:19,fontWeight:900}}>{typeIcons[item.notification_type]}</span>
                <div style={{minWidth:0,flex:1}}>
                  <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
                    <div><span style={{color:"#92743C",fontSize:10,fontWeight:900,letterSpacing:1}}>{typeLabels[item.notification_type].toUpperCase()}</span><h2 style={{margin:"5px 0",color:"#101D35",font:"20px Georgia,serif"}}>{item.title}</h2></div>
                    <span style={{color:"#747B89",fontSize:11,whiteSpace:"nowrap"}}>{new Date(item.created_at).toLocaleString("en-NG",{dateStyle:"medium",timeStyle:"short"})}</span>
                  </div>
                  <p style={{color:"#536071",fontSize:13,lineHeight:1.6,margin:"5px 0 12px"}}>{item.body}</p>
                  <div style={{display:"flex",gap:12,alignItems:"center",flexWrap:"wrap"}}>
                    <a href={item.action_path||"/"} style={{color:"#80612A",fontSize:11,fontWeight:900,textDecoration:"none"}}>Open workspace →</a>
                    {!item.read_at?<button type="button" onClick={()=>void markRead(item.id)} style={{border:0,background:"transparent",padding:0,color:"#536071",cursor:"pointer",fontSize:11,fontWeight:800}}>Mark read</button>:<span style={{color:"#8A919D",fontSize:10}}>Read</span>}
                  </div>
                </div>
                {!item.read_at?<span title="Unread" style={{width:8,height:8,borderRadius:8,background:"#D7B66D",marginTop:5}}/>:null}
              </div>
            </article>)}
        </section>
      </section>
    </main>
  </StaffAuthGate>;
}
const navStyle:React.CSSProperties={color:"#E7EAF0",textDecoration:"none",fontSize:13,padding:"8px 0"};
const cardStyle:React.CSSProperties={background:"#FFFFFF",border:"1px solid #E2E5EA",borderRadius:16,padding:18};
const buttonStyle:React.CSSProperties={border:0,borderRadius:9,background:"#101D35",color:"#FFFFFF",padding:"11px 15px",fontWeight:800,cursor:"pointer",fontSize:12};
