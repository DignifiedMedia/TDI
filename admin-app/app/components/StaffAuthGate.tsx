"use client";

import { useEffect, useMemo, useState } from "react";
import type { CSSProperties, FormEvent, ReactNode } from "react";
import { createClient, type Session } from "@supabase/supabase-js";

type Props = {
  children: ReactNode;
  brand?: "studio" | "institute";
  allowedRoles?: readonly string[];
};

type AccessState = "checking" | "signed-out" | "allowed" | "denied" | "error";

export function StaffAuthGate({ children, brand, allowedRoles }: Props) {
  const supabase = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url && key ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" }
    }) : null;
  }, []);
  const [session, setSession] = useState<Session | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [access, setAccess] = useState<AccessState>("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const roleKey = allowedRoles?.join("|") ?? "";

  useEffect(() => {
    if (!supabase) return;
    let active = true;
    let authEventObserved = false;
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      authEventObserved = true;
      if (!active) return;
      setSession(nextSession);
      setSessionReady(true);
      if (nextSession) setMessage("");
    });
    void supabase.auth.getSession().then(({ data: result, error }) => {
      if (!active || authEventObserved) return;
      if (error) setMessage(error.message);
      setSession(result.session);
      setSessionReady(true);
    }).catch(error => {
      if (!active || authEventObserved) return;
      setMessage(error instanceof Error ? error.message : "Unable to restore the staff session.");
      setSessionReady(true);
    });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, [supabase]);

  useEffect(() => {
    if (!supabase || !sessionReady) return;
    if (!session) { setAccess("signed-out"); return; }

    let active = true;
    setAccess("checking");
    void (async () => {
      try {
        const { data, error } = await supabase.from("staff_memberships").select("brand,role").eq("user_id", session.user.id);
        if (!active) return;
        if (error) {
          setMessage(error.message);
          setAccess("error");
          return;
        }
        const roles = roleKey ? roleKey.split("|") : null;
        const authorised = (data ?? []).some(membership =>
          (!brand || membership.brand === brand) && (!roles || roles.includes(membership.role))
        );
        setAccess(authorised ? "allowed" : "denied");
        if (!authorised) setMessage("This account does not have the staff permissions required for this workspace.");
      } catch (error) {
        if (!active) return;
        setMessage(error instanceof Error ? error.message : "Unable to verify staff permissions.");
        setAccess("error");
      }
    })();
    return () => { active = false; };
  }, [supabase, session?.user.id, sessionReady, brand, roleKey]);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase || !email.trim() || !password) return;
    setBusy(true);
    setMessage("");
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error) setMessage(error.message);
      else if (data.session) { setSession(data.session); setSessionReady(true); }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to sign in. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) setMessage(error.message);
    else { setSession(null); setAccess("signed-out"); }
  }

  const shell: CSSProperties = { minHeight: "100vh", display: "grid", placeItems: "center", padding: 24, background: "#F7F7F5", color: "#172033", fontFamily: "Inter,system-ui,sans-serif" };
  const card: CSSProperties = { width: "min(440px,100%)", background: "#fff", border: "1px solid #E2E5EA", borderRadius: 18, padding: 26, boxShadow: "0 16px 44px rgba(16,29,53,.08)" };
  const field: CSSProperties = { width: "100%", padding: 13, marginTop: 7, border: "1px solid #DDE1E7", borderRadius: 10, font: "inherit", color: "#172033" };
  const button: CSSProperties = { width: "100%", marginTop: 16, padding: 13, border: 0, borderRadius: 10, background: "#101D35", color: "#fff", fontWeight: 800, cursor: "pointer" };

  if (!supabase) return <main style={shell}><section style={card}><small style={{ color: "#A47A2D", letterSpacing: 2 }}>DIGNIFIED MEDIA STUDIOS</small><h1>Staff access is not configured</h1><p>Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY for the admin deployment.</p></section></main>;
  if (!sessionReady || access === "checking") return <main style={shell}><section style={card}><small style={{ color: "#A47A2D", letterSpacing: 2 }}>DIGNIFIED MEDIA STUDIOS</small><h1>Verifying staff access</h1><p>Checking your secure Supabase session and staff permissions…</p></section></main>;
  if (access === "signed-out") return <main style={shell}><form onSubmit={signIn} style={card}>
    <small style={{ color: "#A47A2D", letterSpacing: 2, fontWeight: 800 }}>DIGNIFIED MEDIA STUDIOS</small>
    <h1 style={{ color: "#101D35", font: "32px Georgia,serif", marginBottom: 8 }}>Staff sign in</h1>
    <p style={{ color: "#747B89", fontSize: 13, lineHeight: 1.6 }}>Sign in with your studio staff account to continue to the secure workspace.</p>
    <label style={{ display: "block", marginTop: 18, fontSize: 12, fontWeight: 700 }}>Email<input type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} style={field} /></label>
    <label style={{ display: "block", marginTop: 13, fontSize: 12, fontWeight: 700 }}>Password<input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} style={field} /></label>
    {message && <p role="alert" style={{ color: "#A33B3B", fontSize: 12 }}>{message}</p>}
    <button type="submit" disabled={busy} style={{ ...button, opacity: busy ? .65 : 1 }}>{busy ? "Signing in…" : "Sign in securely"}</button>
  </form></main>;
  if (access === "denied" || access === "error") return <main style={shell}><section style={card}>
    <small style={{ color: "#A47A2D", letterSpacing: 2 }}>DIGNIFIED MEDIA STUDIOS</small>
    <h1 style={{ color: "#101D35", font: "30px Georgia,serif" }}>{access === "denied" ? "Staff permission required" : "Unable to verify access"}</h1>
    <p style={{ color: "#747B89", fontSize: 13, lineHeight: 1.6 }}>{message || "Your account cannot access this section."}</p>
    <button type="button" onClick={() => void signOut()} style={button}>Sign out</button>
  </section></main>;

  return <>{children}</>;
}
