"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";

type Post = { id: string; title: string | null; caption: string | null; status: string; created_at: string; is_featured: boolean };
type Category = { id: string; name: string; slug: string };
type Submission = { id: string; post_id: string; submitted_by: string; moderation_note: string | null; post: Post | null };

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
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    const { data: membership, error: membershipError } = await supabase.from("staff_memberships")
      .select("id").eq("user_id", user.id).eq("brand", "studio").in("role", ["owner", "manager"]).maybeSingle();
    if (membershipError || !membership) { setAuthorised(false); setMessage("This account is not authorised to manage Dignified Media publishing."); return; }
    setAuthorised(true);
    const [p, s, c] = await Promise.all([
      supabase.from("feed_posts").select("id,title,caption,status,created_at,is_featured").eq("brand", "studio").order("created_at", { ascending: false }).limit(100),
      supabase.from("feed_submissions").select("id,post_id,submitted_by,moderation_note,post:feed_posts(id,title,caption,status,created_at,is_featured)").is("reviewed_at", null).order("created_at", { ascending: true }),
      supabase.from("feed_categories").select("id,name,slug").eq("is_active", true).order("sort_order"),
    ]);
    if (p.error) setMessage(p.error.message); else setPosts((p.data ?? []) as Post[]);
    if (s.error) setMessage(s.error.message); else setSubmissions((s.data ?? []) as unknown as Submission[]);
    if (!c.error) setCategories((c.data ?? []) as Category[]);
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

  const publish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supabase || !user || !file) { setMessage("Choose a photograph before publishing."); return; }
    setBusy(true); setMessage("");
    try {
      const { data: post, error: postError } = await supabase.from("feed_posts").insert({
        brand: "studio", created_by: user.id, source: "admin", post_type: "photography",
        title: title.trim(), caption: caption.trim(), category_id: categoryId || null,
        status: "draft", is_featured: featured, published_at: null
      }).select("id").single();
      if (postError) throw postError;
      const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = "studio/" + post.id + "/" + Date.now() + "." + extension;
      const upload = await supabase.storage.from("feed-media").upload(path, file, { upsert: false, contentType: file.type });
      if (upload.error) throw upload.error;
      const media = await supabase.from("feed_media").insert({ post_id: post.id, storage_path: path, alt_text: title.trim() || "Dignified Media photography", media_type: file.type.startsWith("video/") ? "video" : "image" });
      if (media.error) throw media.error;
      const update = await supabase.from("feed_posts").update({ status: "published", published_at: new Date().toISOString() }).eq("id", post.id);
      if (update.error) throw update.error;
      setTitle(""); setCaption(""); setFile(null); setFeatured(false); setMessage("Publication is live."); await load();
    } catch (e) { setMessage(e instanceof Error ? e.message : "Publication failed."); }
    finally { setBusy(false); }
  };

  const review = async (submission: Submission, approve: boolean) => {
    if (!supabase || !user || !submission.post) return;
    setBusy(true); setMessage("");
    try {
      if (approve) {
        const { data: media, error: mediaError } = await supabase.from("feed_media").select("id,storage_path,media_type").eq("post_id", submission.post_id);
        if (mediaError) throw mediaError;
        for (const item of media ?? []) {
          const downloaded = await supabase.storage.from("feed-submissions").download(item.storage_path);
          if (downloaded.error) throw downloaded.error;
          const name = item.storage_path.split("/").pop() || item.id;
          const destination = "client-approved/" + submission.post_id + "/" + name;
          const uploaded = await supabase.storage.from("feed-media").upload(destination, downloaded.data, { upsert: true });
          if (uploaded.error) throw uploaded.error;
          const changed = await supabase.from("feed_media").update({ storage_path: destination }).eq("id", item.id);
          if (changed.error) throw changed.error;
        }
      }
      const postUpdate = await supabase.from("feed_posts").update({
        status: approve ? "published" : "rejected",
        published_at: approve ? new Date().toISOString() : null
      }).eq("id", submission.post_id);
      if (postUpdate.error) throw postUpdate.error;
      const audit = await supabase.from("feed_submissions").update({
        reviewed_by: user.id, reviewed_at: new Date().toISOString(),
        moderation_note: approve ? "Approved for public display." : "Not approved for public display."
      }).eq("id", submission.id);
      if (audit.error) throw audit.error;
      setMessage(approve ? "Client contribution approved and published." : "Client contribution rejected.");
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
    <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}><div><small style={{ color: "#A47A2D", letterSpacing: 2, fontWeight: 800 }}>DIGNIFIED MEDIA STUDIOS</small><h1 style={{ margin: "8px 0", font: "40px Georgia,serif", color: "#101D35" }}>Feed publishing</h1><p style={{ color: "#747B89", marginTop: 0 }}>Curate studio photography and review client contributions.</p></div><button onClick={logout} style={buttonStyle}>Sign out</button></header>
    {message && <p role="status" style={{ ...card, color: "#765E2E" }}>{message}</p>}
    <section style={card}><h2 style={{ color: "#101D35", fontFamily: "Georgia,serif" }}>Publish studio photography</h2><form onSubmit={publish}><label style={labelStyle}>Title<input value={title} onChange={e => setTitle(e.target.value)} required style={fieldStyle} /></label><label style={labelStyle}>Caption<textarea value={caption} onChange={e => setCaption(e.target.value)} rows={3} style={fieldStyle} /></label><label style={labelStyle}>Category<select value={categoryId} onChange={e => setCategoryId(e.target.value)} style={fieldStyle}><option value="">Choose category</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><label style={{ ...labelStyle, display: "flex", alignItems: "center", gap: 9 }}><input type="checkbox" checked={featured} onChange={e => setFeatured(e.target.checked)} /> Feature this publication on the home feed</label><label style={labelStyle}>Photograph or video<input type="file" accept="image/jpeg,image/png,image/webp,video/mp4" onChange={e => setFile(e.target.files?.[0] ?? null)} required style={fieldStyle} /></label><button disabled={busy} style={buttonStyle}>{busy ? "Publishing…" : "Publish to home feed"}</button></form></section>
    <section style={card}><h2 style={{ color: "#101D35", fontFamily: "Georgia,serif" }}>Client submissions · {submissions.length} awaiting review</h2>{submissions.length === 0 ? <p style={{ color: "#747B89" }}>No client submissions awaiting review.</p> : submissions.map(s => <article key={s.id} style={{ borderTop: "1px solid #E2E5EA", padding: "15px 0" }}><b>{s.post?.title || "Client contribution"}</b><p style={{ color: "#747B89", fontSize: 13 }}>{s.post?.caption}</p><div style={{ display: "flex", gap: 10 }}><button disabled={busy} onClick={() => void review(s,true)} style={buttonStyle}>Approve & publish</button><button disabled={busy} onClick={() => void review(s,false)} style={{ ...buttonStyle, background: "#F1F2F4", color: "#172033" }}>Reject</button></div></article>)}</section>
    <section style={card}><h2 style={{ color: "#101D35", fontFamily: "Georgia,serif" }}>Recent publications</h2>{posts.map(p => <div key={p.id} style={{ borderTop: "1px solid #E2E5EA", padding: "12px 0", display: "flex", justifyContent: "space-between", gap: 12 }}><span><b>{p.title || "Untitled publication"}</b><small style={{ display: "block", color: "#747B89", marginTop: 4 }}>{p.status} · {new Date(p.created_at).toLocaleDateString()}</small></span><div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><button disabled={busy || p.status !== "published"} onClick={async () => { if (!supabase) return; await supabase.from("feed_posts").update({ is_featured: !p.is_featured }).eq("id", p.id); await load(); }} style={{ ...buttonStyle, background: "#F1F2F4", color: "#172033" }}>{p.is_featured ? "Unfeature" : "Feature"}</button><button disabled={busy || p.status === "archived"} onClick={async () => { if (!supabase) return; await supabase.from("feed_posts").update({ status: "archived" }).eq("id", p.id); await load(); }} style={{ ...buttonStyle, background: "#F1F2F4", color: "#172033" }}>Archive</button></div></div>)}</section>
  </main>;
}

const fieldStyle: React.CSSProperties = { display: "block", width: "100%", padding: 11, border: "1px solid #E2E5EA", borderRadius: 9, marginTop: 6, font: "inherit", background: "#fff", color: "#172033" };
const labelStyle: React.CSSProperties = { display: "block", fontSize: 12, margin: "12px 0", color: "#536071" };
const buttonStyle: React.CSSProperties = { border: 0, borderRadius: 9, background: "#D7B66D", color: "#101D35", padding: "11px 15px", fontWeight: 800, cursor: "pointer", marginTop: 12 };
