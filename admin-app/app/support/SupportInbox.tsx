"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type Thread = { id:string; client_id:string; subject:string; status:string; priority:string; assigned_staff:string|null; last_message_at:string; client?:{display_name:string|null;phone:string|null}|null };
type Message = { id:string; conversation_id:string; sender_id:string|null; body:string|null; created_at:string };

let browserClient: SupabaseClient | null = null;
function supabase() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY for the admin app.");
  browserClient ??= createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  return browserClient;
}

export default function SupportInbox() {
  const [threads,setThreads] = useState<Thread[]>([]);
  const [selected,setSelected] = useState<string|null>(null);
  const [messages,setMessages] = useState<Message[]>([]);
  const [userId,setUserId] = useState<string|null>(null);
  const [draft,setDraft] = useState("");
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [authRequired,setAuthRequired] = useState(false);
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const active = useMemo(()=>threads.find(t=>t.id===selected) ?? null,[threads,selected]);

  const loadThreads = useCallback(async()=>{
    const client=supabase();
    const {data,error}=await client.from("conversations").select("id,client_id,subject,status,priority,assigned_staff,last_message_at,client:profiles!conversations_client_id_fkey(display_name,phone)").eq("brand","studio").order("last_message_at",{ascending:false});
    if(error) throw error;
    const rows=(data??[]) as unknown as Thread[];
    setThreads(rows);
    if(!selected && rows.length) setSelected(rows[0].id);
  },[selected]);

  const loadMessages = useCallback(async(id:string)=>{
    const {data,error}=await supabase().from("messages").select("id,conversation_id,sender_id,body,created_at").eq("conversation_id",id).order("created_at",{ascending:true});
    if(error) throw error;
    setMessages((data??[]) as Message[]);
  },[]);

  useEffect(()=>{
    let alive=true;
    const client=supabase();
    (async()=>{
      try {
        const {data,error}=await client.auth.getUser();
        if(error) throw error;
        if(!data.user) { if(alive) setAuthRequired(true); return; }
        if(!alive) return;
        setUserId(data.user.id);
        await loadThreads();
      } catch(e) { if(alive) setError(e instanceof Error?e.message:"Could not load the support inbox."); }
      finally { if(alive) setLoading(false); }
    })();
    const channel=client.channel("admin-studio-support")
      .on("postgres_changes",{event:"*",schema:"public",table:"conversations",filter:"brand=eq.studio"},()=>{void loadThreads().catch(e=>setError(e.message));})
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"messages"},payload=>{
        const m=payload.new as Message;
        if(m.conversation_id===selected) setMessages(old=>old.some(x=>x.id===m.id)?old:[...old,m]);
        void loadThreads().catch(e=>setError(e.message));
      }).subscribe();
    return ()=>{alive=false;void client.removeChannel(channel);};
  },[loadThreads,selected]);

  useEffect(()=>{if(selected) void loadMessages(selected).catch(e=>setError(e.message));},[selected,loadMessages]);

  async function signIn(e:React.FormEvent){
    e.preventDefault();setBusy(true);setError("");
    try{const {error}=await supabase().auth.signInWithPassword({email,password});if(error)throw error;setAuthRequired(false);window.location.reload();}
    catch(err){setError(err instanceof Error?err.message:"Sign-in failed.");}
    finally{setBusy(false);}
  }

  async function sendReply(){
    if(!active||!userId||!draft.trim()||busy)return;
    setBusy(true);setError("");setNotice("");
    try{
      const {error}=await supabase().from("messages").insert({conversation_id:active.id,sender_id:userId,body:draft.trim()});
      if(error)throw error;
      setDraft("");setNotice("Reply sent to the customer.");
      await loadMessages(active.id);
    }catch(e){setError(e instanceof Error?e.message:"Reply could not be sent.");}
    finally{setBusy(false);}
  }

  async function updateThread(patch:Partial<Pick<Thread,"status"|"priority"|"assigned_staff">>){
    if(!active)return;
    setError("");setNotice("");
    const {error}=await supabase().from("conversations").update(patch).eq("id",active.id);
    if(error){setError(error.message);return;}
    setNotice("Conversation updated.");await loadThreads();
  }

  return <main style={{padding:"32px 4vw",maxWidth:1500,margin:"0 auto",color:"#17243D"}}>
    <p style={{fontSize:11,letterSpacing:2,color:"#9A7B42",fontWeight:800}}>DIGNIFIED MEDIA · CUSTOMER CARE</p>
    <h1 style={{fontFamily:"Georgia,serif",fontWeight:400,fontSize:38,margin:"8px 0"}}>Support inbox</h1>
    <p style={{color:"#737B87",marginTop:0}}>Reply to customers, assign conversations and keep every booking discussion together.</p>
    {error&&<p style={{background:"#fff1f0",color:"#a33",padding:12,borderRadius:8}}>{error}</p>}
    {notice&&<p style={{background:"#edf8f1",color:"#23613e",padding:12,borderRadius:8}}>{notice}</p>}
    {authRequired?<form onSubmit={signIn} style={{maxWidth:420,background:"white",border:"1px solid #e4e7eb",borderRadius:14,padding:22,display:"grid",gap:12}}><h2 style={{margin:0}}>Staff sign in</h2><p style={{color:"#737B87",fontSize:13}}>Use your authorized Dignified Media staff account.</p><input type="email" required autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="Work email" style={{padding:12,border:"1px solid #ddd",borderRadius:8}}/><input type="password" required autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Password" style={{padding:12,border:"1px solid #ddd",borderRadius:8}}/><button disabled={busy} style={{padding:13,border:0,borderRadius:8,background:"#C6A15B",fontWeight:800}}>{busy?"Signing in…":"Sign in"}</button></form>:loading?<p>Loading inbox…</p>:<div style={{display:"grid",gridTemplateColumns:"minmax(260px,340px) minmax(0,1fr)",gap:18,minHeight:620}}>
      <aside style={{border:"1px solid #e4e7eb",borderRadius:14,background:"#fff",overflow:"auto"}}>
        <div style={{padding:16,borderBottom:"1px solid #e4e7eb",fontWeight:800}}>Conversations ({threads.length})</div>
        {threads.map(t=><button key={t.id} onClick={()=>setSelected(t.id)} style={{display:"block",width:"100%",textAlign:"left",padding:15,border:0,borderBottom:"1px solid #edf0f2",background:selected===t.id?"#f6f2e9":"white",cursor:"pointer",color:"#17243D"}}>
          <strong>{t.client?.display_name||"Customer"}</strong><div style={{fontSize:12,color:"#777",marginTop:5}}>{t.subject}</div><div style={{fontSize:10,color:"#9A7B42",marginTop:7}}>{t.status.replace("_"," ").toUpperCase()} · {t.priority.toUpperCase()}</div>
        </button>)}
        {!threads.length&&<p style={{padding:16,color:"#777"}}>No conversations yet.</p>}
      </aside>
      <section style={{border:"1px solid #e4e7eb",borderRadius:14,background:"#fff",display:"flex",flexDirection:"column",minWidth:0}}>
        {active?<><header style={{padding:17,borderBottom:"1px solid #e4e7eb",display:"flex",gap:12,justifyContent:"space-between",flexWrap:"wrap"}}>
          <div><strong>{active.client?.display_name||"Customer"}</strong><div style={{fontSize:12,color:"#777",marginTop:4}}>{active.client?.phone||active.subject}</div></div>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            <select aria-label="Conversation status" value={active.status} onChange={e=>void updateThread({status:e.target.value})} style={{padding:8,borderRadius:8,border:"1px solid #ddd"}}><option value="open">Open</option><option value="waiting_customer">Waiting for customer</option><option value="waiting_staff">Waiting for staff</option><option value="resolved">Resolved</option></select>
            <select aria-label="Priority" value={active.priority} onChange={e=>void updateThread({priority:e.target.value})} style={{padding:8,borderRadius:8,border:"1px solid #ddd"}}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></select>
            <button onClick={()=>void updateThread({assigned_staff:userId})} style={{padding:"8px 12px",border:0,borderRadius:8,background:"#17243D",color:"white",cursor:"pointer"}}>Assign to me</button>
          </div>
        </header>
        <div style={{flex:1,padding:18,overflowY:"auto",minHeight:350}}>
          {messages.map(m=><div key={m.id} style={{maxWidth:"78%",margin:"10px 0 10px auto",padding:12,borderRadius:12,background:m.sender_id===userId?"#17243D":"#f0f1f3",color:m.sender_id===userId?"white":"#17243D",marginLeft:m.sender_id===userId?"auto":0,marginRight:m.sender_id===userId?0:"auto"}}><div style={{fontSize:13,whiteSpace:"pre-wrap"}}>{m.body||"Attachment"}</div><small style={{opacity:.7,display:"block",marginTop:7}}>{new Date(m.created_at).toLocaleString()}</small></div>)}
          {!messages.length&&<p style={{color:"#888"}}>No messages in this conversation yet.</p>}
        </div>
        <form onSubmit={e=>{e.preventDefault();void sendReply();}} style={{display:"flex",gap:10,padding:14,borderTop:"1px solid #e4e7eb"}}>
          <textarea value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Write a reply to the customer…" maxLength={3000} rows={2} style={{flex:1,resize:"vertical",padding:12,border:"1px solid #ddd",borderRadius:9,font: "inherit"}}/>
          <button disabled={busy||!draft.trim()} style={{padding:"0 20px",border:0,borderRadius:9,background:"#C6A15B",color:"#17243D",fontWeight:800,cursor:"pointer"}}>{busy?"Sending…":"Send reply"}</button>
        </form></>:<div style={{padding:24,color:"#777"}}>Choose a customer conversation to reply.</div>}
      </section>
    </div>}
    <p style={{fontSize:11,color:"#858b95",marginTop:18}}>Messages are visible only to the customer and authorized Dignified Media staff under database row-level security.</p>
  </main>;
}
