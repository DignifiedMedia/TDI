"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

type Post = { id: string; title: string | null; caption: string | null; status: string; created_at: string; is_featured: boolean; allow_comments?: boolean; post_type?: string; scheduled_at?: string | null; publish_until?: string | null };
type Category = { id: string; name: string; slug: string };
type Submission = { id: string; post_id: string; submitted_by: string; moderation_note: string | null; post: Post | null };
type Section = {id:string;slug:string;title:string;layout:string;sort_order:number;is_active:boolean};

export default function FeedAdminPage() {
  const supabase = useMemo<SupabaseClient | null>(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url && key ? createClient(url, key) : null;
  }, []);
  const [user, setUser] = useState<User | null>(null);
  const [authorised, setAuthorised] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [posts, setPosts] = useState<Post[]>([]);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [featured, setFeatured] = useState(false);
  const [postType, setPostType] = useState("photography");
  const [allowComments, setAllowComments] = useState(false);
  const [sectionId, setSectionId] = useState("");
  const [visibility, setVisibility] = useState("public");
  const [scheduledAt, setScheduledAt] = useState("");
  const [publishUntil, setPublishUntil] = useState("");
  const [sections, setSections] = useState<Section[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [pendingComments, setPendingComments] = useState<any[]>([]);
  const [categoryName, setCategoryName] = useState("");
  const [categorySlug, setCategorySlug] = useState("");
  const [analytics, setAnalytics] = useState({likes:0,saves:0,shares:0,bookings:0});
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    const { data: membership, error: membershipError } = await supabase.from("staff_memberships")
      .select("id").eq("user_id", user.id).eq("brand", "studio").in("role", ["owner", "manager", "moderator"]).maybeSingle();
    if (membershipError || !membership) { setAuthorised(false); setMessage("This account is not authorised to manage Dignified Media publishing."); return; }
    setAuthorised(true);
    const [p, s, c, sec, rep, events, comments] = await Promise.all([
      supabase.from("feed_posts").select("id,title,caption,status,created_at,is_featured,allow_comments,post_type,scheduled_at,publish_until").eq("brand", "studio").order("created_at", { ascending: false }).limit(100),
      supabase.from("feed_submissions").select("id,post_id,submitted_by,moderation_note,post:feed_posts(id,title,caption,status,created_at,is_featured)").is("reviewed_at", null).order("created_at", { ascending: true }),
      supabase.from("feed_categories").select("id,name,slug").eq("is_active", true).order("sort_order"),
      supabase.from("feed_sections").select("id,slug,title,layout,sort_order,is_active").eq("brand","studio").order("sort_order"),
      supabase.from("feed_reports").select("id,post_id,reason,status,created_at,post:feed_posts(title)").eq("status","open").order("created_at",{ascending:false}).limit(50),
      supabase.from("feed_analytics").select("event_type").limit(5000),
      supabase.from("feed_comments").select("id,post_id,user_id,body,created_at,post:feed_posts(title)").eq("status","pending").order("created_at",{ascending:true}).limit(100),
    ]);
    if (p.error) setMessage(p.error.message); else setPosts((p.data ?? []) as Post[]);
    if (s.error) setMessage(s.error.message); else setSubmissions((s.data ?? []) as unknown as Submission[]);
    if (!c.error) setCategories((c.data ?? []) as Category[]);
    if (!sec.error) setSections((sec.data ?? []) as Section[]);
    if (!rep.error) setReports((rep.data ?? []) as any[]);
    if (!comments.error) setPendingComments((comments.data ?? []) as any[]);
    if (!events.error) setAnalytics({likes:(events.data ?? []).filter((x:any)=>x.event_type==="like").length,saves:(events.data ?? []).filter((x:any)=>x.event_type==="save").length,shares:(events.data ?? []).filter((x:any)=>x.event_type==="share").length,bookings:(events.data ?? []).filter((x:any)=>x.event_type==="booking_click").length});
  }, [supabase, user]);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => setUser(data.session?.user ?? null));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user ?? null));
    return () => data.subscription.unsubscribe();
  }, [supabase]);
  useEffect(() => { if (user) void load(); else setAuthorised(false); }, [user, load]);

  const signIn = async (event: FormEvent) => {
    event.preventDefault(); if (!supabase) return;
    setBusy(true); setMessage("");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setMessage(error.message); else setUser(data.user);
    setBusy(false);
  };

  const publish = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || !user || files.length === 0) { setMessage("Choose at least one photograph or video before publishing."); return; }
    if (postType === "video" && files.length > 1) { setMessage("A video publication can contain one video file."); return; }
    if (scheduledAt && new Date(scheduledAt).getTime() <= Date.now()) { setMessage("Choose a future publication date and time."); return; }
    if (publishUntil && new Date(publishUntil).getTime() <= (scheduledAt ? new Date(scheduledAt).getTime() : Date.now())) { setMessage("The unpublish date must be after the publication date."); return; }
    if (files.some(file => file.size > 15 * 1024 * 1024)) { setMessage("Each media file must be 15 MB or smaller."); return; }
    if (files.some(file => !["image/jpeg","image/png","image/webp","video/mp4"].includes(file.type))) { setMessage("Use JPG, PNG, WebP or MP4 files only."); return; }
    setBusy(true); setMessage("");
    try {
      const { data: post, error: postError } = await supabase.from("feed_posts").insert({
        brand: "studio", created_by: user.id, source: "admin", post_type: postType,
        title: title.trim(), caption: caption.trim(), category_id: categoryId || null, section_id: sectionId || null, visibility,
        status: "draft", is_featured: featured, allow_comments: allowComments, scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null, publish_until: publishUntil ? new Date(publishUntil).toISOString() : null, published_at: null
      }).select("id").single();
      if (postError) throw postError;
      const mediaRows = [];
      for (const [index, selectedFile] of files.entries()) {
        const extension = selectedFile.name.split(".").pop()?.toLowerCase() || "jpg";
        const path = "studio/" + post.id + "/" + Date.now() + "-" + index + "." + extension;
        const upload = await supabase.storage.from("feed-media").upload(path, selectedFile, { upsert: false, contentType: selectedFile.type });
        if (upload.error) throw upload.error;
        mediaRows.push({ post_id: post.id, storage_path: path, alt_text: title.trim() || "Dignified Media photography", media_type: selectedFile.type.startsWith("video/") ? "video" : "image", sort_order: index });
      }
      const media = await supabase.from("feed_media").insert(mediaRows);
      if (media.error) throw media.error;
      const publication = await supabase.from("feed_posts").update({status:scheduledAt ? "scheduled" : "published",published_at:scheduledAt ? null : new Date().toISOString()}).eq("id",post.id);
      if (publication.error) throw publication.error;
      setTitle(""); setCaption(""); setFiles([]); setFeatured(false); setPostType("photography"); setAllowComments(false); setSectionId(""); setVisibility("public"); setScheduledAt(""); setPublishUntil(""); setMessage(scheduledAt ? "Publication scheduled." : "Publication is live."); await load();
    } catch (e) { setMessage(e instanceof Error ? e.message : "Publication failed."); }
    finally { setBusy(false); }
  };

  const review = async (submission: Submission, action: "approve" | "reject" | "changes") => {
    const approve = action === "approve";
    if (!supabase || !user || !submission.post) return;
    setBusy(true); setMessage("");
    try {
      if (approve) {
        const { data: media, error: mediaError } = await supabase.from("feed_media").select("id,storage_path,media_type").eq("post_id", submission.post_id);
        if (mediaError) throw mediaError;
        for (const item of media ?? []) {
          if (item.storage_path.startsWith("client-approved/")) continue;
          const downloaded = await supabase.storage.from("feed-submissions").download(item.storage_path);
          if (downloaded.error) throw downloaded.error;
          const name = item.storage_path.split("/").pop() || item.id;
          const destination = "client-approved/" + submission.post_id + "/" + name;
          const uploaded = await supabase.storage.from("feed-media").upload(destination, downloaded.data, { upsert: true });
          if (uploaded.error) throw uploaded.error;
          const changed = await supabase.from("feed_media").update({ storage_path: destination }).eq("id", item.id);
          if (changed.error) throw changed.error;
          const removedPrivateCopy = await supabase.storage.from("feed-submissions").remove([item.storage_path]);
          if (removedPrivateCopy.error) throw removedPrivateCopy.error;
        }
      }
      const postUpdate = await supabase.from("feed_posts").update({
        status: approve ? "published" : action === "changes" ? "changes_requested" : "rejected",
        published_at: approve ? new Date().toISOString() : null
      }).eq("id", submission.post_id);
      if (postUpdate.error) throw postUpdate.error;
      const audit = await supabase.from("feed_submissions").update({
        reviewed_by: user.id, reviewed_at: new Date().toISOString(),
        moderation_note: approve ? "Approved for public display." : action === "changes" ? "Please revise this contribution and resubmit." : "Not approved for public display.", change_request_note: action === "changes" ? "Please revise this contribution and resubmit." : null
      }).eq("id", submission.id);
      if (audit.error) throw audit.error;
      setMessage(approve ? "Client contribution approved and published." : action === "changes" ? "Revision requested from client." : "Client contribution rejected.");
      await load();
    } catch (e) { setMessage(e instanceof Error ? e.message : "Moderation action failed."); }
    finally { setBusy(false); }
  };

  const logout = async () => { if (supabase) await supabase.auth.signOut(); setUser(null); setAuthorised(false); };
  const pageStyle: CSSProperties = { minHeight: "100vh", background: "#F7F7F5", color: "#172033", fontFamily: "Inter,system-ui,sans-serif", padding: "32px clamp(16px,5vw,64px)" };
  const card: React.CSSProperties = { background: "#fff", border: "1px solid #E2E5EA", borderRadius: 16, padding: 20, marginBottom: 16 };
  if (!supabase) return <main style={pageStyle}><h1>Dignified Media · Feed publishing</h1><p>Configure NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY to connect the staff publishing workspace.</p></main>;
  if (!user) return <main style={{ ...pageStyle, display: "grid", placeItems: "center" }}><form onSubmit={signIn} style={{ ...card, width: "min(420px,100%)" }}><small style={{ color: "#A47A2D", letterSpacing: 2 }}>DIGNIFIED MEDIA STUDIOS</small><h1 style={{ color: "#101D35", fontFamily: "Georgia,serif" }}>Feed publishing</h1><p style={{ color: "#747B89", fontSize: 13 }}>Sign in with an authorised studio owner or manager account.</p><label style={{ display: "block", fontSize: 12, marginTop: 16 }}>Email<input required type="email" value={email} onChange={e => setEmail(e.target.value)} style={fieldStyle} /></label><label style={{ display: "block", fontSize: 12, marginTop: 12 }}>Password<input required type="password" value={password} onChange={e => setPassword(e.target.value)} style={fieldStyle} /></label><button disabled={busy} style={buttonStyle}>{busy ? "Signing in…" : "Sign in"}</button>{message && <p role="status">{message}</p>}</form></main>;
  if (!authorised) return <main style={pageStyle}><h1>Publishing access required</h1><p>{message || "Checking studio permissions…"}</p><button onClick={logout} style={buttonStyle}>Sign out</button></main>;

  return <main style={pageStyle}>
    <a href="/notifications" style={{ display: "inline-block", marginBottom: 12, color: "#80612A", fontWeight: 800, fontSize: 13, textDecoration: "none" }}>Staff notifications →</a>
    <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}><div><small style={{ color: "#A47A2D", letterSpacing: 2, fontWeight: 800 }}>DIGNIFIED MEDIA STUDIOS</small><h1 style={{ margin: "8px 0", font: "40px Georgia,serif", color: "#101D35" }}>Feed publishing</h1><p style={{ color: "#747B89", marginTop: 0 }}>Curate studio photography and review client contributions.</p></div><button onClick={logout} style={buttonStyle}>Sign out</button></header>
    {message && <p role="status" style={{ ...card, color: "#765E2E" }}>{message}</p>}
    <section style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:12,marginBottom:16 }}>
      {[
        ["Published posts",posts.filter(p=>p.status==="published").length],
        ["Pending reviews",submissions.length],
        ["Featured posts",posts.filter(p=>p.is_featured).length],
        ["Scheduled posts",posts.filter(p=>p.status==="scheduled").length],
        ["Likes",analytics.likes],["Saves",analytics.saves],["Shares",analytics.shares],["Booking clicks",analytics.bookings]
      ].map(([label,value])=><div key={String(label)} style={{...card,marginBottom:0}}><small style={{color:"#747B89"}}>{label}</small><h2 style={{font:"28px Georgia,serif",color:"#101D35",margin:"8px 0 0"}}>{value}</h2></div>)}
    </section>
    <section style={card}><h2 style={{ color: "#101D35", fontFamily: "Georgia,serif" }}>Publish studio photography</h2><form onSubmit={publish}><label style={labelStyle}>Title<input value={title} onChange={e => setTitle(e.target.value)} required style={fieldStyle} /></label><label style={labelStyle}>Caption<textarea value={caption} onChange={e => setCaption(e.target.value)} rows={3} style={fieldStyle} /></label><label style={labelStyle}>Content format<select value={postType} onChange={e => setPostType(e.target.value)} style={fieldStyle}><option value="photography">Single photography</option><option value="collection">Photography collection</option><option value="video">Short video</option><option value="announcement">Studio announcement</option><option value="promotion">Promotion</option><option value="testimonial">Client testimonial</option><option value="tip">Photography tip</option></select></label><label style={labelStyle}>Category<select value={categoryId} onChange={e => setCategoryId(e.target.value)} style={fieldStyle}><option value="">Choose category</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label style={labelStyle}>Home feed section<select value={sectionId} onChange={e => setSectionId(e.target.value)} style={fieldStyle}><option value="">Use default feed placement</option>{sections.filter(s=>s.is_active).map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label><label style={labelStyle}>Visibility<select value={visibility} onChange={e=>setVisibility(e.target.value)} style={fieldStyle}><option value="public">Public</option><option value="unlisted">Unlisted</option></select></label><label style={{ ...labelStyle, display: "flex", alignItems: "center", gap: 9 }}><input type="checkbox" checked={allowComments} onChange={e => setAllowComments(e.target.checked)} /> Allow comments (moderated)</label><label style={labelStyle}>Schedule publication (optional)<input type="datetime-local" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)} style={fieldStyle} /></label><label style={labelStyle}>Unpublish after (optional)<input type="datetime-local" value={publishUntil} onChange={e => setPublishUntil(e.target.value)} style={fieldStyle} /></label><label style={{ ...labelStyle, display: "flex", alignItems: "center", gap: 9 }}><input type="checkbox" checked={featured} onChange={e => setFeatured(e.target.checked)} /> Feature this publication on the home feed</label><label style={labelStyle}>Photograph or video<input type="file" accept="image/jpeg,image/png,image/webp,video/mp4" multiple={postType === "collection"} onChange={e => setFiles(Array.from(e.target.files ?? []))} required style={fieldStyle} /><small style={{color:"#747B89"}}>{files.length} file(s) selected. Choose multiple images for a collection.</small></label><button disabled={busy} style={buttonStyle}>{busy ? "Publishing…" : "Publish to home feed"}</button></form></section>
    <section style={card}><h2 style={{ color: "#101D35", fontFamily: "Georgia,serif" }}>Client submissions · {submissions.length} awaiting review</h2>{submissions.length === 0 ? <p style={{ color: "#747B89" }}>No client submissions awaiting review.</p> : submissions.map(s => <article key={s.id} style={{ borderTop: "1px solid #E2E5EA", padding: "15px 0" }}><b>{s.post?.title || "Client contribution"}</b><p style={{ color: "#747B89", fontSize: 13 }}>{s.post?.caption}</p><div style={{ display: "flex", gap: 10 }}><button disabled={busy} onClick={() => void review(s,"approve")} style={buttonStyle}>Approve & publish</button><button disabled={busy} onClick={() => void review(s,"changes")} style={{ ...buttonStyle, background: "#F1F2F4", color: "#172033" }}>Request changes</button><button disabled={busy} onClick={() => void review(s,"reject")} style={{ ...buttonStyle, background: "#F1F2F4", color: "#172033" }}>Reject</button></div></article>)}</section>
    <section style={card}><h2 style={{ color: "#101D35", fontFamily: "Georgia,serif" }}>Photography categories</h2><form onSubmit={async event=>{event.preventDefault();if(!supabase||!categoryName.trim())return;const slug=categorySlug.trim()||categoryName.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/(^-|-$)/g,"");const result=await supabase.from("feed_categories").insert({name:categoryName.trim(),slug,is_active:true,sort_order:categories.length+1});if(result.error)setMessage(result.error.message);else{setCategoryName("");setCategorySlug("");await load();}}} style={{display:"flex",gap:8,flexWrap:"wrap"}}><input value={categoryName} onChange={e=>setCategoryName(e.target.value)} placeholder="Category name" style={{...fieldStyle,flex:1,minWidth:150}}/><input value={categorySlug} onChange={e=>setCategorySlug(e.target.value)} placeholder="Slug (optional)" style={{...fieldStyle,flex:1,minWidth:150}}/><button disabled={busy} style={buttonStyle}>Add category</button></form><div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:12}}>{categories.map(category=><span key={category.id} style={{background:"#F1F2F4",padding:"7px 10px",borderRadius:18,fontSize:12}}>{category.name}</span>)}</div></section>
    <section style={card}><h2 style={{ color: "#101D35", fontFamily: "Georgia,serif" }}>Feed sections & ordering</h2>{sections.map((section,index)=><div key={section.id} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,borderTop:"1px solid #E2E5EA",padding:"10px 0"}}><span><b>{section.title}</b><small style={{display:"block",color:"#747B89"}}>{section.layout} · position {section.sort_order}</small></span><div style={{display:"flex",gap:6}}><button style={buttonStyle} disabled={busy||index===0} onClick={async()=>{if(!supabase)return;const prev=sections[index-1];await Promise.all([supabase.from("feed_sections").update({sort_order:prev.sort_order}).eq("id",section.id),supabase.from("feed_sections").update({sort_order:section.sort_order}).eq("id",prev.id)]);await load();}}>↑</button><button style={buttonStyle} disabled={busy||index===sections.length-1} onClick={async()=>{if(!supabase)return;const next=sections[index+1];await Promise.all([supabase.from("feed_sections").update({sort_order:next.sort_order}).eq("id",section.id),supabase.from("feed_sections").update({sort_order:section.sort_order}).eq("id",next.id)]);await load();}}>↓</button></div></div>)}</section>
    <section style={card}><h2 style={{ color: "#101D35", fontFamily: "Georgia,serif" }}>Comment moderation · {pendingComments.length} pending</h2>{pendingComments.length?pendingComments.map(comment=><div key={comment.id} style={{borderTop:"1px solid #E2E5EA",padding:"12px 0"}}><b>{comment.post?.title||"Feed publication"}</b><p>{comment.body}</p><button style={buttonStyle} onClick={async()=>{if(!supabase||!user)return;const result=await supabase.from("feed_comments").update({status:"visible",moderated_by:user.id,moderated_at:new Date().toISOString()}).eq("id",comment.id);if(result.error)setMessage(result.error.message);await load();}}>Approve</button><button style={{...buttonStyle,background:"#F1F2F4",color:"#172033",marginLeft:8}} onClick={async()=>{if(!supabase||!user)return;await supabase.from("feed_comments").update({status:"hidden",moderated_by:user.id,moderated_at:new Date().toISOString()}).eq("id",comment.id);await load();}}>Hide</button></div>):<p style={{color:"#747B89"}}>No comments awaiting moderation.</p>}</section>
    <section style={card}><h2 style={{ color: "#101D35", fontFamily: "Georgia,serif" }}>Reports & moderation</h2>{reports.length?reports.map(report=><div key={report.id} style={{borderTop:"1px solid #E2E5EA",padding:"12px 0"}}><b>{report.post?.title||"Reported publication"}</b><p style={{color:"#747B89"}}>{report.reason}</p><button style={buttonStyle} onClick={async()=>{if(!supabase)return;await supabase.from("feed_reports").update({status:"resolved"}).eq("id",report.id);await load();}}>Mark resolved</button></div>):<p style={{color:"#747B89"}}>No open reports.</p>}</section>
    <section style={card}><h2 style={{ color: "#101D35", fontFamily: "Georgia,serif" }}>Recent publications</h2>{posts.map(p => <div key={p.id} style={{ borderTop: "1px solid #E2E5EA", padding: "12px 0", display: "flex", justifyContent: "space-between", gap: 12 }}><span><b>{p.title || "Untitled publication"}</b><small style={{ display: "block", color: "#747B89", marginTop: 4 }}>{p.status} · {new Date(p.created_at).toLocaleDateString()}</small></span><div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button disabled={busy || p.status !== "published"} onClick={async () => { if (!supabase) return; const {error}=await supabase.from("feed_posts").update({ is_featured: !p.is_featured }).eq("id", p.id); if(error)setMessage(error.message); await load(); }} style={{ ...buttonStyle, background: "#F1F2F4", color: "#172033" }}>{p.is_featured ? "Unfeature" : "Feature"}</button><button disabled={busy} onClick={async()=>{if(!supabase)return;const title=window.prompt("Publication title",p.title||"");if(title===null)return;const caption=window.prompt("Publication caption",p.caption||"");if(caption===null)return;const {error}=await supabase.from("feed_posts").update({title:title.trim(),caption:caption.trim(),edited_at:new Date().toISOString()}).eq("id",p.id);if(error)setMessage(error.message);await load();}} style={{...buttonStyle,background:"#F1F2F4",color:"#172033"}}>Edit</button><button disabled={busy || p.status === "archived" || p.status === "removed"} onClick={async () => { if (!supabase) return; const {error}=await supabase.from("feed_posts").update({ status: p.status==="published"?"draft":"published",published_at:p.status==="published"?null:new Date().toISOString(),is_featured:p.status==="published"?false:p.is_featured }).eq("id", p.id);if(error)setMessage(error.message);await load(); }} style={{ ...buttonStyle, background: "#F1F2F4", color: "#172033" }}>{p.status==="published"?"Unpublish":"Publish now"}</button><button disabled={busy || p.status === "archived"} onClick={async () => { if (!supabase) return; const {error}=await supabase.from("feed_posts").update({ status: "archived",is_featured:false }).eq("id", p.id);if(error)setMessage(error.message); await load(); }} style={{ ...buttonStyle, background: "#F1F2F4", color: "#172033" }}>Archive</button></div></div>)}</section>
  </main>;
}

const fieldStyle: React.CSSProperties = { display: "block", width: "100%", padding: 11, border: "1px solid #E2E5EA", borderRadius: 9, marginTop: 6, font: "inherit", background: "#fff", color: "#172033" };
const labelStyle: React.CSSProperties = { display: "block", fontSize: 12, margin: "12px 0", color: "#536071" };
const buttonStyle: React.CSSProperties = { border: 0, borderRadius: 9, background: "#D7B66D", color: "#101D35", padding: "11px 15px", fontWeight: 800, cursor: "pointer", marginTop: 12 };
