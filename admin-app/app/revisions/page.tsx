"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type RevisionRow = {
  id:string; gallery_id:string; client_id:string; request_text:string;
  status:"submitted"|"accepted"|"in_progress"|"completed"|"declined";
  revision_round:number; staff_response:string|null; reviewed_by:string|null;
  created_at:string; updated_at:string;
};
type GalleryRow = { id:string; booking_id:string|null; delivered_at:string|null };
type ProfileRow = { id:string; display_name:string|null; phone:string|null };

let client:SupabaseClient|null=null;
function db(){
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!key) throw new Error("Admin Supabase environment variables are missing.");
  client??=createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  return client;
}

const transitions:Record<RevisionRow["status"],RevisionRow["status"][]> = {
  submitted:["accepted","declined"], accepted:["in_progress","declined"],
  in_progress:["completed","declined"], completed:[], declined:[]
};
const label:Record<RevisionRow["status"],string> = {
  submitted:"Submitted",accepted:"Accepted",in_progress:"In progress",completed:"Completed",declined:"Declined"
};

export default function RevisionsPage(){
  const [rows,setRows]=useState<RevisionRow[]>([]);
  const [galleries,setGalleries]=useState<Record<string,GalleryRow>>({});
  const [profiles,setProfiles]=useState<Record<string,ProfileRow>>({});
  const [responses,setResponses]=useState<Record<string,string>>({});
  const [filter,setFilter]=useState("open");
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
    const {data,error:queryError}=await c.from("studio_revision_requests")
      .select("id,gallery_id,client_id,request_text,status,revision_round,staff_response,reviewed_by,created_at,updated_at")
      .order("created_at",{ascending:false});
    if(queryError) throw queryError;
    const list=(data??[]) as RevisionRow[];
    setRows(list);
    const galleryIds=[...new Set(list.map(x=>x.gallery_id))];
    const clientIds=[...new Set(list.map(x=>x.client_id))];
    if(galleryIds.length){
      const {data:gs,error:ge}=await c.from("galleries").select("id,booking_id,delivered_at").in("id",galleryIds);
      if(ge) throw ge;
      setGalleries(Object.fromEntries(((gs??[]) as GalleryRow[]).map(x=>[x.id,x])));
    }else setGalleries({});
    if(clientIds.length){
      const {data:ps,error:pe}=await c.from("profiles").select("id,display_name,phone").in("id",clientIds);
      if(pe) throw pe;
      setProfiles(Object.fromEntries(((ps??[]) as ProfileRow[]).map(x=>[x.id,x])));
    }else setProfiles({});
  },[]);

  useEffect(()=>{let alive=true;(async()=>{try{await load();}catch(e){if(alive)setError(e instanceof Error?e.message:"Could not load revision requests.");}finally{if(alive)setLoading(false);}})();return()=>{alive=false;};},[load]);

  async function signIn(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy("signin");setError("");
    const form=new FormData(e.currentTarget);
    const {error}=await db().auth.signInWithPassword({email:String(form.get("email")||""),password:String(form.get("password")||"")});
    if(error)setError(error.message);
    else{setAuth(false);try{await load();}catch(err){setError(err instanceof Error?err.message:"Could not load revision requests.");}}
    setBusy(null);
  }

  async function update(row:RevisionRow,next:RevisionRow["status"]){
    if(busy||!transitions[row.status].includes(next))return;
    setBusy(row.id);setError("");setNotice("");
    try{
      const {data:userData,error:userError}=await db().auth.getUser();
      if(userError||!userData.user)throw userError||new Error("Staff sign-in required.");
      const response=responses[row.id]?.trim()||null;
      const patch:{status:RevisionRow["status"];staff_response:string|null;reviewed_by:string|null}={
        status:next,staff_response:response,reviewed_by:userData.user.id
      };
      const {data,error:updateError}=await db().from("studio_revision_requests").update(patch)
        .eq("id",row.id).eq("status",row.status)
        .select("id");
      if(updateError)throw updateError;
      if(!data?.length)throw new Error("This request was already updated. Refresh the queue before making another change.");
      setNotice("Revision request updated: "+label[next]+".");
      await load();
    }catch(e){setError(e instanceof Error?e.message:"Could not update this revision request.");}
    finally{setBusy(null);}
  }

  const visible=rows.filter(row=>filter==="all"||(filter==="open"?["submitted","accepted","in_progress"].includes(row.status):row.status===filter));
  return <main style={{maxWidth:1180,margin:"0 auto",padding:"32px 4vw",color:"#17243D"}}>
    <a href="/" style={{color:"#9A7B42",fontWeight:700,textDecoration:"none"}}>← Admin overview</a>
    <p style={{fontSize:11,letterSpacing:2,color:"#9A7B42",fontWeight:800,marginTop:26}}>DIGNIFIED MEDIA · GALLERY DELIVERY</p>
    <h1 style={{fontFamily:"Georgia,serif",fontWeight:400,fontSize:38,margin:"8px 0"}}>Photo revision requests</h1>
    <p style={{color:"#737B87",marginTop:0}}>Review customer correction requests and record each staff decision. Customer gallery access remains private.</p>
    {error&&<p role="alert" style={{background:"#fff1f0",color:"#a33",padding:12,borderRadius:8}}>{error}</p>}
    {notice&&<p role="status" style={{background:"#edf8f1",color:"#23613e",padding:12,borderRadius:8}}>{notice}</p>}
    {auth?<form onSubmit={signIn} style={{maxWidth:420,display:"grid",gap:12,padding:22,border:"1px solid #e4e7eb",borderRadius:14}}>
      <h2 style={{margin:0}}>Staff sign in</h2>
      <input name="email" type="email" required placeholder="Work email" autoComplete="email" style={{padding:12,border:"1px solid #ddd",borderRadius:8}}/>
      <input name="password" type="password" required placeholder="Password" autoComplete="current-password" style={{padding:12,border:"1px solid #ddd",borderRadius:8}}/>
      <button disabled={busy==="signin"} style={{padding:13,border:0,borderRadius:8,background:"#C6A15B",fontWeight:800}}>Sign in</button>
    </form>:loading?<p>Loading revision requests…</p>:<>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",margin:"22px 0"}}>
        {["open","submitted","accepted","in_progress","completed","declined","all"].map(value=><button key={value} onClick={()=>setFilter(value)} style={{padding:"8px 12px",borderRadius:20,border:"1px solid #ddd",background:filter===value?"#17243D":"white",color:filter===value?"white":"#17243D",fontWeight:700,cursor:"pointer"}}>{value==="open"?"Open":value==="all"?"All":label[value as RevisionRow["status"]]}</button>)}
      </div>
      {visible.length===0?<p style={{padding:24,background:"#f7f7f5",borderRadius:12}}>No revision requests in this view.</p>:<div style={{display:"grid",gap:14}}>
        {visible.map(row=>{const profile=profiles[row.client_id];const gallery=galleries[row.gallery_id];return <article key={row.id} style={{border:"1px solid #e4e7eb",borderRadius:14,padding:20,background:"white"}}>
          <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}>
            <div><strong style={{fontSize:18}}>{profile?.display_name||"Customer"}</strong><div style={{fontSize:12,color:"#737B87",marginTop:4}}>{profile?.phone||"No phone on profile"} · Gallery {row.gallery_id.slice(0,8)}</div></div>
            <span style={{fontSize:11,fontWeight:800,color:"#59616b",background:"#f1f2f3",padding:"7px 10px",borderRadius:20,height:"fit-content"}}>{label[row.status].toUpperCase()}</span>
          </div>
          <div style={{display:"flex",gap:20,flexWrap:"wrap",marginTop:12,fontSize:12,color:"#737B87"}}>
            <span>Revision round {row.revision_round}</span><span>Submitted {new Date(row.created_at).toLocaleString()}</span><span>{gallery?.delivered_at?"Gallery delivered":"Delivery date unavailable"}</span>
          </div>
          <div style={{background:"#f7f7f5",padding:15,borderRadius:9,marginTop:15,whiteSpace:"pre-wrap",lineHeight:1.6}}>{row.request_text}</div>
          {row.staff_response&&<p style={{fontSize:13,color:"#59616b"}}><strong>Previous staff response:</strong> {row.staff_response}</p>}
          {transitions[row.status].length>0&&<div style={{marginTop:14,display:"grid",gap:9}}>
            <textarea value={responses[row.id]??""} onChange={e=>setResponses(old=>({...old,[row.id]:e.target.value}))} maxLength={3000} rows={3} placeholder="Write a response visible to the customer (optional)" style={{padding:11,border:"1px solid #ddd",borderRadius:8,font:"inherit"}}/>
            <div style={{display:"flex",gap:9,flexWrap:"wrap"}}>
              {transitions[row.status].map(next=><button key={next} disabled={busy===row.id} onClick={()=>void update(row,next)} style={{padding:"10px 15px",border:0,borderRadius:8,background:next==="declined"?"#f3e5e3":"#17243D",color:next==="declined"?"#873b35":"white",fontWeight:700,cursor:"pointer"}}>{busy===row.id?"Saving…":next==="in_progress"?"Start work":label[next]}</button>)}
            </div>
            <small style={{color:"#737B87"}}>Status changes are checked against the current status to prevent overwriting a newer staff decision.</small>
          </div>}
        </article>;})}
      </div>}
    </>}
  </main>;
}
