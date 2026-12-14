"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type RequestRow = {
  id:string; booking_id:string; client_id:string; requested_starts_at:string;
  requested_ends_at:string; customer_note:string|null; status:string;
  staff_note:string|null; created_at:string; reviewed_at:string|null;
};
type BookingRow = { id:string; starts_at:string; status:string };
type ProfileRow = { id:string; display_name:string|null; phone:string|null };

let client:SupabaseClient|null=null;
function db(){
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!key) throw new Error("Admin Supabase environment variables are missing.");
  client??=createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  return client;
}

export default function ReschedulesPage(){
  const [rows,setRows]=useState<RequestRow[]>([]);
  const [bookings,setBookings]=useState<Record<string,BookingRow>>({});
  const [profiles,setProfiles]=useState<Record<string,ProfileRow>>({});
  const [notes,setNotes]=useState<Record<string,string>>({});
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [auth,setAuth]=useState(false);

  const load=useCallback(async()=>{
    const c=db();
    const {data:userData,error:userError}=await c.auth.getUser();
    if(userError) throw userError;
    if(!userData.user){setAuth(true);return;}
    const {data,error:requestError}=await c.from("studio_reschedule_requests")
      .select("id,booking_id,client_id,requested_starts_at,requested_ends_at,customer_note,status,staff_note,created_at,reviewed_at")
      .order("created_at",{ascending:false});
    if(requestError) throw requestError;
    const list=(data??[]) as RequestRow[];
    setRows(list);
    const bookingIds=[...new Set(list.map(x=>x.booking_id))];
    const clientIds=[...new Set(list.map(x=>x.client_id))];
    if(bookingIds.length){
      const {data:bs,error:be}=await c.from("bookings").select("id,starts_at,status").in("id",bookingIds);
      if(be) throw be;
      setBookings(Object.fromEntries(((bs??[]) as BookingRow[]).map(x=>[x.id,x])));
    }else setBookings({});
    if(clientIds.length){
      const {data:ps,error:pe}=await c.from("profiles").select("id,display_name,phone").in("id",clientIds);
      if(pe) throw pe;
      setProfiles(Object.fromEntries(((ps??[]) as ProfileRow[]).map(x=>[x.id,x])));
    }else setProfiles({});
  },[]);

  useEffect(()=>{let alive=true;(async()=>{try{await load();}catch(e){if(alive)setError(e instanceof Error?e.message:"Could not load reschedule requests.");}finally{if(alive)setLoading(false);}})();return()=>{alive=false;};},[load]);

  async function signIn(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy("signin");setError("");
    const form=new FormData(e.currentTarget);
    const {error}=await db().auth.signInWithPassword({email:String(form.get("email")||""),password:String(form.get("password")||"")});
    if(error)setError(error.message);else{setAuth(false);try{await load();}catch(err){setError(err instanceof Error?err.message:"Could not load requests.");}}
    setBusy(null);
  }
  async function approve(row:RequestRow){
    if(busy)return;
    setBusy(row.id);setError("");setNotice("");
    try{
      const {error:approvalError}=await db().rpc("approve_studio_reschedule",{
        p_request_id:row.id,p_staff_note:notes[row.id]?.trim()||null
      });
      if(approvalError){
        const message=approvalError.message.toLowerCase().includes("exclusion")||approvalError.message.toLowerCase().includes("conflict")
          ? "That time conflicts with another confirmed photographer booking. The original booking was left unchanged."
          : approvalError.message;
        setError(message);
      }else{
        setNotice("Reschedule approved. The booking time has been updated.");
        await load();
      }
    }catch(e){
      setError(e instanceof Error?e.message:"Could not approve this reschedule request.");
    }finally{setBusy(null);}
  }

  async function decline(row:RequestRow){
    if(busy)return;
    setBusy(row.id);setError("");setNotice("");
    try{
      const {data:userData,error:userError}=await db().auth.getUser();
      if(userError||!userData.user){setError(userError?.message||"Staff sign-in required.");return;}
      const {data:updated,error:updateError}=await db().from("studio_reschedule_requests").update({
        status:"declined",staff_note:notes[row.id]?.trim()||null,reviewed_by:userData.user.id,reviewed_at:new Date().toISOString()
      }).eq("id",row.id).eq("status","pending").select("id").maybeSingle();
      if(updateError)setError(updateError.message);
      else if(!updated)setError("This request has already changed. Refresh the list before reviewing it again.");
      else{setNotice("Request declined. The original booking time was not changed.");await load();}
    }catch(e){
      setError(e instanceof Error?e.message:"Could not decline this reschedule request.");
    }finally{setBusy(null);}
  }

  return <main style={{maxWidth:1180,margin:"0 auto",padding:"32px 4vw",color:"#17243D"}}>
    <a href="/" style={{color:"#9A7B42",fontWeight:700,textDecoration:"none"}}>← Admin overview</a>
    <p style={{fontSize:11,letterSpacing:2,color:"#9A7B42",fontWeight:800,marginTop:26}}>DIGNIFIED MEDIA · STUDIO OPERATIONS</p>
    <h1 style={{fontFamily:"Georgia,serif",fontWeight:400,fontSize:38,margin:"8px 0"}}>Reschedule requests</h1>
    <p style={{color:"#737B87",marginTop:0}}>Review customer requests against the current booking before confirming a new session time.</p>
    {error&&<p role="alert" style={{background:"#fff1f0",color:"#a33",padding:12,borderRadius:8}}>{error}</p>}
    {notice&&<p role="status" style={{background:"#edf8f1",color:"#23613e",padding:12,borderRadius:8}}>{notice}</p>}
    {auth?<form onSubmit={signIn} style={{maxWidth:420,display:"grid",gap:12,padding:22,border:"1px solid #e4e7eb",borderRadius:14}}>
      <h2 style={{margin:0}}>Staff sign in</h2><input name="email" type="email" required placeholder="Work email" autoComplete="email" style={{padding:12,border:"1px solid #ddd",borderRadius:8}}/>
      <input name="password" type="password" required placeholder="Password" autoComplete="current-password" style={{padding:12,border:"1px solid #ddd",borderRadius:8}}/>
      <button disabled={busy==="signin"} style={{padding:13,border:0,borderRadius:8,background:"#C6A15B",fontWeight:800}}>Sign in</button>
    </form>:loading?<p>Loading requests…</p>:rows.length===0?<p style={{padding:24,background:"#f7f7f5",borderRadius:12}}>No reschedule requests have been submitted.</p>:<div style={{display:"grid",gap:14}}>
      {rows.map(row=>{const booking=bookings[row.booking_id];const profile=profiles[row.client_id];return <article key={row.id} style={{border:"1px solid #e4e7eb",borderRadius:14,padding:20,background:"white"}}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
          <div><strong style={{fontSize:18}}>{profile?.display_name||"Customer"}</strong><div style={{fontSize:12,color:"#737B87",marginTop:4}}>{profile?.phone||"No phone on profile"} · Booking {row.booking_id.slice(0,8)}</div></div>
          <span style={{fontSize:11,fontWeight:800,color:row.status==="pending"?"#946c22":"#58616d",background:row.status==="pending"?"#fbf3df":"#eef0f2",padding:"7px 10px",borderRadius:20,height:"fit-content"}}>{row.status.toUpperCase()}</span>
        </div>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:12,marginTop:18}}>
          <div style={{background:"#f7f7f5",padding:13,borderRadius:9}}><small style={{color:"#737B87"}}>CURRENT SESSION</small><p style={{margin:"6px 0 0",fontWeight:700}}>{booking?new Date(booking.starts_at).toLocaleString():"Booking details unavailable"}</p><small>{booking?.status||""}</small></div>
          <div style={{background:"#f7f7f5",padding:13,borderRadius:9}}><small style={{color:"#737B87"}}>REQUESTED SESSION</small><p style={{margin:"6px 0 0",fontWeight:700}}>{new Date(row.requested_starts_at).toLocaleString()}</p><small>Until {new Date(row.requested_ends_at).toLocaleTimeString()}</small></div>
        </div>
        {row.customer_note&&<p style={{fontSize:13,marginTop:14}}><strong>Customer note:</strong> {row.customer_note}</p>}
        {row.staff_note&&<p style={{fontSize:13,color:"#59616b"}}><strong>Staff note:</strong> {row.staff_note}</p>}
        {row.status==="pending"&&<div style={{marginTop:14,display:"grid",gap:9}}>
          <textarea value={notes[row.id]??""} onChange={e=>setNotes(old=>({...old,[row.id]:e.target.value}))} placeholder="Optional note to record with your decision" rows={2} style={{padding:11,border:"1px solid #ddd",borderRadius:8,font:"inherit"}}/>
          <div style={{display:"flex",gap:9,alignItems:"center",flexWrap:"wrap"}}>
            <button disabled={busy===row.id} onClick={()=>void approve(row)} style={{padding:"10px 15px",border:0,borderRadius:8,background:"#17243D",color:"white",fontWeight:700,cursor:"pointer"}}>{busy===row.id?"Saving…":"Approve & move booking"}</button>
            <button disabled={busy===row.id} onClick={()=>void decline(row)} style={{padding:"10px 15px",border:0,borderRadius:8,background:"#f3e5e3",color:"#873b35",fontWeight:700,cursor:"pointer"}}>Decline request</button>
            <small style={{color:"#737B87"}}>Approval updates the booking and request together; photographer overlap is checked by the database constraint.</small>
          </div>
        </div>}
      </article>;})}
    </div>}
  </main>;
}
