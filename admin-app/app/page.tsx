"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { StaffAuthGate } from "./components/StaffAuthGate";

type Metric = {
  label: string;
  value: number | string;
  description: string;
  href: string;
};
type StaffRole = "owner" | "manager" | "photographer" | "editor" | "support_agent" | "moderator" | "finance";

const roles: StaffRole[] = ["owner", "manager", "photographer", "editor", "support_agent", "moderator", "finance"];
const roleLabels: Record<StaffRole, string> = {
  owner: "Owner",
  manager: "Super Admin",
  photographer: "Photographer",
  editor: "Photo Editor",
  support_agent: "Customer Support",
  moderator: "Feed Moderator",
  finance: "Finance"
};
const styles = {
  shell: { minHeight: "100vh", background: "#F5F6F8", color: "#172033", fontFamily: "Inter,system-ui,sans-serif" },
  side: { background: "#101D35", color: "#FFFFFF", padding: "28px 22px", display: "flex", flexDirection: "column" as const, gap: 15 },
  brand: { color: "#D7B66D", textDecoration: "none", letterSpacing: 3, fontWeight: 900, fontSize: 18 },
  link: { color: "#E7EAF0", textDecoration: "none", fontSize: 13, padding: "8px 0" },
  active: { color: "#D7B66D", textDecoration: "none", fontSize: 13, fontWeight: 900, padding: "8px 0" },
  card: { background: "#FFFFFF", border: "1px solid #E2E5EA", borderRadius: 16, padding: 20 },
  button: { display: "inline-block", borderRadius: 9, padding: "11px 15px", background: "#101D35", color: "#FFFFFF", textDecoration: "none", fontWeight: 800, fontSize: 12 }
};

export default function Home() {
  const supabase = useMemo<SupabaseClient | null>(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url && key ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" }
    }) : null;
  }, []);
  const [role, setRole] = useState<StaffRole | null>(null);
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState("");

  const load = useCallback(async () => {
    if (!supabase) {
      setError("Admin Supabase configuration is missing.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const { data: userData, error: userError } = await supabase.auth.getUser();
    if (userError || !userData.user) {
      setError(userError?.message || "Sign in again to load your studio dashboard.");
      setLoading(false);
      return;
    }

    const { data: memberships, error: membershipError } = await supabase.from("staff_memberships")
      .select("role")
      .eq("user_id", userData.user.id)
      .eq("brand", "studio")
      .in("role", roles);
    if (membershipError) {
      setError(membershipError.message);
      setLoading(false);
      return;
    }

    const memberRoles = (memberships ?? []).map(item => item.role as StaffRole);
    const selectedRole = (["owner", "manager", "support_agent", "photographer", "editor", "moderator", "finance"] as StaffRole[])
      .find(item => memberRoles.includes(item)) ?? null;
    if (!selectedRole) {
      setError("No active Dignified Media staff role was found for this account.");
      setLoading(false);
      return;
    }
    setRole(selectedRole);

    const next: Metric[] = [];
    const warnings: string[] = [];
    const addMetric = async (
      label: string,
      href: string,
      description: string,
      query: () => Promise<{ count: number | null; error: { message: string } | null }>
    ) => {
      try {
        const result = await query();
        if (result.error) {
          warnings.push(result.error.message);
          next.push({ label, href, description, value: "—" });
        } else {
          next.push({ label, href, description, value: result.count ?? 0 });
        }
      } catch (requestError) {
        warnings.push(requestError instanceof Error ? requestError.message : "A dashboard metric could not be loaded.");
        next.push({ label, href, description, value: "—" });
      }
    };

    const allManagement = selectedRole === "owner" || selectedRole === "manager";
    await addMetric(
      "Unread alerts",
      "/notifications",
      "New bookings, messages, verified payments and announcements",
      async () => await supabase.from("studio_staff_notifications").select("id", { count: "exact", head: true })
        .is("read_at", null).then(result => result)
    );
    if (allManagement || selectedRole === "support_agent" || selectedRole === "photographer") {
      await addMetric(
        "Upcoming bookings",
        "/orders",
        "Future studio sessions",
        async () => await supabase.from("bookings").select("id", { count: "exact", head: true })
          .eq("brand", "studio")
          .gte("starts_at", new Date().toISOString())
          .then(result => result)
      );
    }
    if (allManagement || selectedRole === "support_agent") {
      await addMetric(
        "Customer conversations",
        "/chats",
        "Conversations available to the support team",
        async () => await supabase.from("conversations").select("id", { count: "exact", head: true })
          .eq("brand", "studio").then(result => result)
      );
      await addMetric(
        "Human handoffs",
        "/chats",
        "Customers waiting for a staff reply",
        async () => await supabase.from("conversations").select("id", { count: "exact", head: true })
          .eq("brand", "studio").eq("human_handoff", true).then(result => result)
      );
    }
    if (allManagement || selectedRole === "finance") {
      await addMetric(
        "Print orders",
        "/orders",
        "Orders in the studio fulfilment workflow",
        async () => await supabase.from("studio_print_orders").select("id", { count: "exact", head: true })
          .then(result => result)
      );
      await addMetric(
        "Verified payments",
        "/finance",
        "Successful Paystack and booking payment records",
        async () => await supabase.from("payments").select("id", { count: "exact", head: true })
          .eq("brand", "studio").eq("status", "success").then(result => result)
      );
    }
    if (allManagement || selectedRole === "moderator") {
      await addMetric(
        "Pending feed reviews",
        "/feed",
        "Client submissions awaiting moderation",
        async () => await supabase.from("feed_submissions").select("id", { count: "exact", head: true })
          .is("reviewed_at", null).then(result => result)
      );
      await addMetric(
        "Open content reports",
        "/feed",
        "Feed reports requiring review",
        async () => await supabase.from("feed_reports").select("id", { count: "exact", head: true })
          .eq("status", "open").then(result => result)
      );
    }
    if (allManagement || selectedRole === "editor") {
      await addMetric(
        "Photo corrections",
        "/orders",
        "Client correction requests in progress",
        async () => await supabase.from("gallery_correction_requests").select("id", { count: "exact", head: true })
          .in("status", ["submitted", "in_review", "needs_clarification"]).then(result => result)
      );
    }

    setMetrics(next);
    setError(warnings.length ? "Some counts could not be retrieved for this staff role. Unavailable values are shown as —." : "");
    setUpdatedAt(new Date().toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" }));
    setLoading(false);
  }, [supabase]);

  useEffect(() => { void load(); }, [load]);

  return <StaffAuthGate brand="studio" allowedRoles={roles}>
    <main style={{ ...styles.shell, display: "grid", gridTemplateColumns: "230px minmax(0,1fr)" }}>
      <aside style={styles.side}>
        <a href="/" style={styles.brand}>DIGNIFIED MEDIA</a>
        <p style={{ color: "#B8C0CE", fontSize: 10, letterSpacing: 2, margin: "0 0 25px" }}>STAFF WORKSPACE</p>
        <a href="/" style={styles.active}>Dashboard</a>
        <a href="/notifications" style={styles.link}>Notifications</a>
        {role && ["owner", "manager", "support_agent"].includes(role) ? <a href="/chats" style={styles.link}>Customer chats</a> : null}
        {role && ["owner", "manager", "photographer", "editor", "support_agent"].includes(role) ? <a href="/orders" style={styles.link}>Orders & bookings</a> : null}
        {role && ["owner", "manager", "moderator"].includes(role) ? <a href="/feed" style={styles.link}>Feed & publishing</a> : null}
        {role && ["owner", "manager", "finance"].includes(role) ? <a href="/finance" style={styles.link}>Finance</a> : null}
        {role && ["owner", "manager"].includes(role) ? <a href="/team" style={styles.link}>Team & access</a> : null}
        {role && ["owner", "manager"].includes(role) ? <a href="/settings" style={styles.link}>Settings</a> : null}
        <div style={{ flex: 1 }} />
        <p style={{ color: "#8F9AAF", fontSize: 10, lineHeight: 1.6 }}>Private studio workspace. Client galleries and delivery links remain private.</p>
      </aside>

      <section style={{ padding: "38px clamp(18px,4vw,54px)", minWidth: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 18, alignItems: "start", flexWrap: "wrap" }}>
          <div>
            <p style={{ color: "#92743C", letterSpacing: 2, fontSize: 10, fontWeight: 900 }}>DIGNIFIED MEDIA STUDIOS · OVERVIEW</p>
            <h1 style={{ margin: "8px 0", font: "40px Georgia,serif", color: "#101D35" }}>Owner dashboard</h1>
            <p style={{ color: "#747B89", fontSize: 13, lineHeight: 1.6, maxWidth: 680 }}>A live overview of the work queues available to your staff role.</p>
          </div>
          <button type="button" onClick={() => void load()} disabled={loading} style={{ border: 0, borderRadius: 9, background: "#101D35", color: "#FFFFFF", padding: "11px 15px", fontWeight: 800, cursor: "pointer", opacity: loading ? .65 : 1 }}>{loading ? "Refreshing…" : "Refresh dashboard"}</button>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", margin: "18px 0 24px" }}>
          {role ? <span style={{ background: "#F7F0E1", color: "#80612A", borderRadius: 30, padding: "7px 11px", fontSize: 10, fontWeight: 900, letterSpacing: 1 }}>{roleLabels[role].toUpperCase()}</span> : null}
          <span style={{ color: "#747B89", fontSize: 11 }}>{updatedAt ? `Updated ${updatedAt}` : "Loading current studio data…"}</span>
        </div>

        {error ? <p role="status" style={{ background: "#FFF7E8", border: "1px solid #EAD9B5", color: "#765E2E", borderRadius: 10, padding: 12, fontSize: 12, lineHeight: 1.6 }}>{error}</p> : null}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(210px,1fr))", gap: 14 }}>
          {loading && metrics.length === 0
            ? Array.from({ length: 4 }).map((_, index) => <article key={index} style={styles.card}><div style={{ color: "#747B89", fontSize: 12 }}>Loading studio metrics…</div><div style={{ font: "34px Georgia,serif", marginTop: 15, color: "#101D35" }}>—</div></article>)
            : metrics.map(metric => <a key={metric.label} href={metric.href} style={{ ...styles.card, color: "inherit", textDecoration: "none", transition: "border-color .15s ease" }}>
              <p style={{ color: "#747B89", fontSize: 11, fontWeight: 800, margin: 0 }}>{metric.label}</p>
              <div style={{ font: "36px Georgia,serif", color: "#101D35", margin: "12px 0 5px", fontVariantNumeric: "tabular-nums" }}>{metric.value}</div>
              <p style={{ color: "#747B89", fontSize: 11, lineHeight: 1.5, margin: 0 }}>{metric.description}</p>
              <span style={{ display: "inline-block", marginTop: 14, color: "#92743C", fontSize: 11, fontWeight: 900 }}>Open queue →</span>
            </a>)}
        </div>

        <section style={{ ...styles.card, marginTop: 22 }}>
          <p style={{ color: "#92743C", fontSize: 10, fontWeight: 900, letterSpacing: 2, marginTop: 0 }}>QUICK ACCESS</p>
          <h2 style={{ margin: "4px 0 14px", color: "#101D35", font: "25px Georgia,serif" }}>Studio workspaces</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
            <a href="/notifications" style={styles.button}>Notifications</a>
            {role && ["owner", "manager", "support_agent"].includes(role) ? <a href="/chats" style={styles.button}>Customer chats</a> : null}
            {role && ["owner", "manager", "photographer", "editor", "support_agent"].includes(role) ? <a href="/orders" style={styles.button}>Orders & bookings</a> : null}
            {role && ["owner", "manager", "moderator"].includes(role) ? <a href="/feed" style={styles.button}>Feed moderation</a> : null}
            {role && ["owner", "manager", "finance"].includes(role) ? <a href="/finance" style={styles.button}>Finance</a> : null}
            {role && ["owner", "manager"].includes(role) ? <a href="/team" style={styles.button}>Manage team</a> : null}
          </div>
        </section>
      </section>
    </main>
  </StaffAuthGate>;
}
