"use client";

import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { useParams } from "next/navigation";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

type EventInfo = { title: string; upload_closes_at: string; uploads_open: boolean; max_uploads: number };
const MAX_BYTES = 15 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

export default function GuestEventGalleryPage() {
  const params = useParams<{ token: string }>();
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  const supabase = useMemo<SupabaseClient | null>(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url && key ? createClient(url, key) : null;
  }, []);
  const [event, setEvent] = useState<EventInfo | null>(null);
  const [guestName, setGuestName] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [completed, setCompleted] = useState(0);

  useEffect(() => {
    let active = true;
    if (!supabase || !token) {
      setNotice("This event link is not valid.");
      setLoading(false);
      return;
    }
    void supabase.functions.invoke("event-gallery", { body: { action: "access", token } })
      .then(({ data, error }) => {
        if (!active) return;
        if (error || data?.error) setNotice(data?.error || error?.message || "This event is unavailable.");
        else setEvent(data as EventInfo);
      })
      .catch(() => { if (active) setNotice("This event could not be loaded. Check your connection and try again."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [supabase, token]);

  const chooseFiles = (value: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(value.target.files || []);
    if (selected.length > 10) {
      setFiles([]);
      setNotice("Choose up to 10 images at a time.");
      return;
    }
    const invalid = selected.find(file => !ALLOWED_TYPES.has(file.type) || file.size < 1 || file.size > MAX_BYTES);
    if (invalid) {
      setFiles([]);
      setNotice("Use JPG, PNG, WebP or HEIC images up to 15 MB each.");
      return;
    }
    setFiles(selected);
    setNotice("");
    setCompleted(0);
  };

  const submit = async () => {
    if (!supabase || !event || !event.uploads_open) return;
    if (guestName.trim().length < 2 || guestName.trim().length > 80) {
      setNotice("Enter your name (2–80 characters).");
      return;
    }
    if (!consent) {
      setNotice("Please confirm that you have permission to share these photographs.");
      return;
    }
    if (!files.length) {
      setNotice("Choose at least one photograph to upload.");
      return;
    }
    setBusy(true);
    setNotice("");
    setCompleted(0);
    let sent = 0;
    try {
      for (const file of files) {
        const prepared = await supabase.functions.invoke("event-gallery", {
          body: {
            action: "prepare_upload",
            token,
            guest_name: guestName.trim(),
            content_type: file.type,
            file_size_bytes: file.size,
            consent: true,
          },
        });
        if (prepared.error || prepared.data?.error) throw new Error(prepared.data?.error || prepared.error?.message || "Could not prepare a secure upload.");
        const stored = await supabase.storage.from("studio-event-uploads").uploadToSignedUrl(
          prepared.data.path,
          prepared.data.upload_token,
          file,
          { contentType: file.type, upsert: false },
        );
        if (stored.error) throw new Error(stored.error.message);
        const finished = await supabase.functions.invoke("event-gallery", {
          body: { action: "complete_upload", token, path: prepared.data.path },
        });
        if (finished.error || finished.data?.error) throw new Error(finished.data?.error || finished.error?.message || "The image could not be submitted for review.");
        sent += 1;
        setCompleted(sent);
      }
      setFiles([]);
      setConsent(false);
      setNotice(sent === 1 ? "Your photograph has been submitted for studio review." : sent + " photographs have been submitted for studio review.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Some images could not be submitted. Review the message and try again.");
    } finally {
      setBusy(false);
    }
  };

  const totalMb = (files.reduce((sum, file) => sum + file.size, 0) / (1024 * 1024)).toFixed(1);
  const page: React.CSSProperties = { minHeight: "100vh", background: "#F5F6F8", color: "#101D35", padding: "32px 18px", fontFamily: "Inter,system-ui" };
  const card: React.CSSProperties = { maxWidth: 620, margin: "28px auto", padding: 24, border: "1px solid #E2E5EA", borderRadius: 18, background: "#fff", boxShadow: "0 12px 42px rgba(16,29,53,.06)" };
  const field: React.CSSProperties = { width: "100%", boxSizing: "border-box", padding: 12, marginTop: 8, border: "1px solid #DDE1E7", borderRadius: 9, color: "#101D35", font: "inherit" };
  const button: React.CSSProperties = { width: "100%", padding: 14, marginTop: 16, border: 0, borderRadius: 9, background: "#D7B66D", color: "#101D35", fontWeight: 800, cursor: "pointer" };
  const muted: React.CSSProperties = { color: "#747B89", fontSize: 13, lineHeight: 1.65 };
  const closed = Boolean(event && !event.uploads_open);

  return <main style={page}>
    <div style={{ maxWidth: 620, margin: "0 auto", color: "#92743C", letterSpacing: 3, fontWeight: 900, fontSize: 11 }}>DIGNIFIED MEDIA</div>
    <section style={card}>
      <p style={{ color: "#92743C", letterSpacing: 2, fontSize: 10, fontWeight: 900 }}>EVENT GUEST GALLERY</p>
      {loading ? <p style={muted}>Loading your event…</p> : !event ? <><h1 style={{ fontFamily: "Georgia,serif", fontSize: 28, fontWeight: 400 }}>Event unavailable</h1><p style={muted}>{notice || "This link may be invalid or revoked."}</p></> : <>
        <h1 style={{ color: "#101D35", fontFamily: "Georgia,serif", fontWeight: 400, fontSize: 30, lineHeight: 1.2 }}>{event.title}</h1>
        <p style={muted}>Share photographs from this occasion with the studio. Every upload is private until the Dignified Media team reviews it.</p>
        <p style={muted}>Uploads close: {new Date(event.upload_closes_at).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}</p>
        {closed ? <div style={{ background: "#F1EADB", borderRadius: 10, padding: 14, marginTop: 18 }}><b>Guest uploads are closed</b><p style={muted}>Thank you for being part of this event. Contact the studio if you need help.</p></div> : <>
          <label style={{ display: "block", marginTop: 20, fontSize: 12, fontWeight: 700 }}>Your name<input style={field} value={guestName} onChange={value => setGuestName(value.target.value)} maxLength={80} placeholder="Enter your name" /></label>
          <label style={{ display: "block", marginTop: 18, fontSize: 12, fontWeight: 700 }}>Choose photographs<input style={field} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple onChange={chooseFiles} /></label>
          <p style={muted}>{files.length ? files.length + " selected · " + totalMb + " MB total" : "Up to 10 images per submission. Each image must be 15 MB or smaller."}</p>
          <label style={{ display: "flex", alignItems: "flex-start", gap: 9, marginTop: 16, fontSize: 12, lineHeight: 1.6 }}>
            <input type="checkbox" checked={consent} onChange={value => setConsent(value.target.checked)} style={{ marginTop: 3 }} />
            I confirm I have permission to share these photographs with Dignified Media for this event. I understand that uploads are private and reviewed by the studio.
          </label>
          <button style={{ ...button, opacity: busy || !files.length || !consent ? .55 : 1 }} disabled={busy || !files.length || !consent} onClick={() => void submit()}>{busy ? "Uploading " + completed + " of " + files.length + "…" : "Submit photographs securely"}</button>
        </>}
      </>}
      {!!notice && <p role="status" style={{ ...muted, color: notice.includes("submitted") ? "#245B38" : "#8A3C32", marginTop: 14 }}>{notice}</p>}
    </section>
    <p style={{ ...muted, maxWidth: 620, margin: "0 auto", textAlign: "center" }}>DIGNIFIED MEDIA · PRIVATE EVENT CONTRIBUTIONS</p>
  </main>;
}
