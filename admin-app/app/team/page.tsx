"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { StaffAuthGate } from "../components/StaffAuthGate";

type StaffRole = "manager" | "photographer" | "editor" | "support_agent" | "moderator" | "finance";
type TeamMember = {
  id: string;
  user_id: string;
  role: StaffRole | "owner";
  email: string;
  display_name: string;
  can_view_studio_photos: boolean;
  created_at: string;
  invitation_pending: boolean;
};
type AuditItem = {
  id: string;
  target_email: string;
  action: "invited" | "role_changed" | "deactivated";
  role: string | null;
  created_at: string;
};

const roleOptions: { value: StaffRole; label: string; description: string }[] = [
  { value: "manager", label: "Super Admin", description: "Studio-wide operations, team coordination and content management. Cannot change owner access." },
  { value: "support_agent", label: "Customer Support", description: "Customer chats, booking support and follow-up." },
  { value: "photographer", label: "Photographer", description: "Only bookings assigned to their account." },
  { value: "editor", label: "Photo Editor", description: "Gallery correction work and assigned editing tasks." },
  { value: "moderator", label: "Feed Moderator", description: "Feed posts, client submissions and content moderation." },
  { value: "finance", label: "Finance", description: "Payment and print-order review. Cannot verify or mark provider payments successful." }
];

const palette = {
  navy: "#101D35",
  gold: "#D7B66D",
  ink: "#172033",
  muted: "#747B89",
  line: "#E2E5EA",
  paper: "#F6F7F9",
  white: "#FFFFFF"
};

const buttonStyle: CSSProperties = {
  border: 0,
  borderRadius: 10,
  padding: "11px 16px",
  background: palette.navy,
  color: palette.white,
  fontWeight: 800,
  cursor: "pointer"
};
const inputStyle: CSSProperties = {
  width: "100%",
  padding: "12px 13px",
  border: "1px solid #DDE1E7",
  borderRadius: 10,
  background: palette.white,
  color: palette.ink,
  font: "inherit"
};
const cardStyle: CSSProperties = {
  background: palette.white,
  border: `1px solid ${palette.line}`,
  borderRadius: 16,
  padding: 20
};

function friendlyRole(role: string): string {
  return roleOptions.find(option => option.value === role)?.label ?? role;
}
function formattedDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
}

export default function TeamPage() {
  const supabase = useMemo<SupabaseClient | null>(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url && key ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" }
    }) : null;
  }, []);

  const [members, setMembers] = useState<TeamMember[]>([]);
  const [audit, setAudit] = useState<AuditItem[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<StaffRole>("support_agent");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!supabase) {
      setError("Admin Supabase configuration is missing.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const { data, error: invokeError } = await supabase.functions.invoke<{
      members: TeamMember[];
      audit: AuditItem[];
    }>("admin-staff-access", { body: { action: "list" } });
    if (invokeError) {
      setError(invokeError.message || "Could not load the studio team.");
      setLoading(false);
      return;
    }
    setMembers(data?.members ?? []);
    setAudit(data?.audit ?? []);
    setLoading(false);
  }, [supabase]);

  useEffect(() => { void load(); }, [load]);

  async function invoke(payload: Record<string, string>) {
    if (!supabase) throw new Error("Admin Supabase configuration is missing.");
    const { data, error: invokeError } = await supabase.functions.invoke<{ ok?: boolean; message?: string; error?: string }>(
      "admin-staff-access",
      { body: payload }
    );
    if (invokeError) throw new Error(invokeError.message || "The staff access request failed.");
    if (data?.error) throw new Error(data.error);
    return data;
  }

  async function inviteStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      const result = await invoke({ action: "invite", email: email.trim(), role });
      setNotice(result?.message || "Staff access updated.");
      setEmail("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The invitation could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  async function changeRole(member: TeamMember, nextRole: StaffRole) {
    if (member.role === nextRole) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await invoke({ action: "change_role", target_user_id: member.user_id, role: nextRole });
      setNotice(`Updated ${member.email} to ${friendlyRole(nextRole)}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "The role could not be changed.");
    } finally {
      setBusy(false);
    }
  }

  async function deactivate(member: TeamMember) {
    const accepted = window.confirm(`Remove Dignified Media staff access for ${member.email}? Their customer account will not be deleted.`);
    if (!accepted) return;
    setBusy(true);
    setNotice("");
    setError("");
    try {
      await invoke({ action: "deactivate", target_user_id: member.user_id });
      setNotice(`Dignified Media staff access removed for ${member.email}. Their customer account remains active.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Staff access could not be removed.");
    } finally {
      setBusy(false);
    }
  }

  const activeMembers = members.filter(member => !member.invitation_pending).length;
  const pendingInvites = members.filter(member => member.invitation_pending).length;

  return <StaffAuthGate brand="studio" allowedRoles={["owner"]}>
    <main style={{ minHeight: "100vh", background: palette.paper, color: palette.ink, fontFamily: "Inter,system-ui,sans-serif" }}>
      <header style={{ background: palette.navy, color: palette.white, padding: "22px clamp(18px,5vw,64px)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
        <div>
          <a href="/" style={{ color: palette.gold, textDecoration: "none", letterSpacing: 3, fontWeight: 900 }}>DIGNIFIED MEDIA</a>
          <div style={{ color: "#B8C0CE", fontSize: 11, letterSpacing: 2, marginTop: 6 }}>OWNER WORKSPACE · TEAM & ACCESS</div>
        </div>
        <nav style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13 }}>
          <a href="/" style={{ color: palette.white, textDecoration: "none" }}>Dashboard</a>
          <a href="/chats" style={{ color: palette.white, textDecoration: "none" }}>Chats</a>
          <a href="/orders" style={{ color: palette.white, textDecoration: "none" }}>Orders</a>
          <a href="/notifications" style={{ color: palette.white, textDecoration: "none" }}>Notifications</a>
          <a href="/finance" style={{ color: palette.white, textDecoration: "none" }}>Finance</a>
          <a href="/settings" style={{ color: palette.gold, textDecoration: "none", fontWeight: 800 }}>Settings</a>
        </nav>
      </header>

      <section style={{ maxWidth: 1180, margin: "0 auto", padding: "34px clamp(16px,4vw,42px) 64px" }}>
        <p style={{ color: "#92743C", letterSpacing: 2, fontSize: 11, fontWeight: 800 }}>ACCESS CONTROL</p>
        <h1 style={{ margin: "8px 0", font: "38px Georgia,serif", color: palette.navy }}>Manage your studio team</h1>
        <p style={{ color: palette.muted, lineHeight: 1.65, maxWidth: 760, marginTop: 0 }}>
          Invite staff by email, give each person only the permissions needed for their work, and review every access change.
        </p>

        {notice && <div role="status" style={{ margin: "18px 0", padding: 13, background: "#EEF7F0", border: "1px solid #C8E1CF", color: "#245B35", borderRadius: 10, fontSize: 13 }}>{notice}</div>}
        {error && <div role="alert" style={{ margin: "18px 0", padding: 13, background: "#FFF0EF", border: "1px solid #EBC9C6", color: "#87342D", borderRadius: 10, fontSize: 13 }}>{error}</div>}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12, margin: "22px 0" }}>
          <article style={cardStyle}><small style={{ color: palette.muted }}>Studio staff accounts</small><div style={{ fontSize: 30, fontWeight: 800, color: palette.navy, marginTop: 5 }}>{members.length}</div></article>
          <article style={cardStyle}><small style={{ color: palette.muted }}>Active accounts</small><div style={{ fontSize: 30, fontWeight: 800, color: palette.navy, marginTop: 5 }}>{activeMembers}</div></article>
          <article style={cardStyle}><small style={{ color: palette.muted }}>Invitations awaiting acceptance</small><div style={{ fontSize: 30, fontWeight: 800, color: palette.navy, marginTop: 5 }}>{pendingInvites}</div></article>
        </div>

        <section style={{ ...cardStyle, marginTop: 20 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 18, alignItems: "start", flexWrap: "wrap" }}>
            <div>
              <h2 style={{ margin: 0, color: palette.navy, font: "25px Georgia,serif" }}>Invite a team member</h2>
              <p style={{ color: palette.muted, fontSize: 13, lineHeight: 1.6, marginBottom: 0 }}>The invitation is sent through Supabase Auth. Existing Dignified Media accounts can be added without creating a second account.</p>
            </div>
            <span style={{ background: "#F7F0E1", color: "#80612A", borderRadius: 20, padding: "7px 10px", fontSize: 10, fontWeight: 900, letterSpacing: 1 }}>OWNER ONLY</span>
          </div>
          <form onSubmit={inviteStaff} style={{ display: "grid", gridTemplateColumns: "minmax(220px,1.4fr) minmax(200px,1fr) auto", gap: 12, alignItems: "end", marginTop: 20 }}>
            <label style={{ fontSize: 12, fontWeight: 800, color: palette.ink }}>Staff Gmail / email
              <input required type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@gmail.com" style={{ ...inputStyle, display: "block", marginTop: 7 }} />
            </label>
            <label style={{ fontSize: 12, fontWeight: 800, color: palette.ink }}>Role
              <select value={role} onChange={event => setRole(event.target.value as StaffRole)} style={{ ...inputStyle, display: "block", marginTop: 7 }}>
                {roleOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <button type="submit" disabled={busy} style={{ ...buttonStyle, minHeight: 44, opacity: busy ? 0.65 : 1 }}>{busy ? "Sending…" : "Send invitation"}</button>
          </form>
          <p style={{ color: palette.muted, fontSize: 11, lineHeight: 1.6, marginBottom: 0 }}>
            {roleOptions.find(option => option.value === role)?.description} A Super Admin cannot add or remove another owner.
          </p>
        </section>

        <section style={{ ...cardStyle, marginTop: 18 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
            <div><h2 style={{ margin: 0, color: palette.navy, font: "25px Georgia,serif" }}>Current team</h2><p style={{ color: palette.muted, fontSize: 12, marginBottom: 0 }}>Studio permissions are separate from customer account access.</p></div>
            <button type="button" onClick={() => void load()} disabled={loading || busy} style={{ ...buttonStyle, background: "#EEF0F3", color: palette.navy }}>Refresh</button>
          </div>

          {loading ? <p style={{ color: palette.muted, padding: 20 }}>Loading the staff register…</p> :
            members.length === 0 ? <p style={{ color: palette.muted, padding: 20 }}>No studio staff memberships were returned.</p> :
            <div style={{ overflowX: "auto", marginTop: 18 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 720, fontSize: 13 }}>
                <thead><tr style={{ textAlign: "left", color: palette.muted, borderBottom: `1px solid ${palette.line}` }}>
                  <th style={{ padding: "12px 9px" }}>Team member</th><th style={{ padding: "12px 9px" }}>Current role</th><th style={{ padding: "12px 9px" }}>Status</th><th style={{ padding: "12px 9px" }}>Added</th><th style={{ padding: "12px 9px" }}>Access</th>
                </tr></thead>
                <tbody>
                  {members.map(member => <tr key={member.id} style={{ borderBottom: `1px solid ${palette.line}` }}>
                    <td style={{ padding: "13px 9px" }}><strong style={{ display: "block", color: palette.navy }}>{member.display_name}</strong><small style={{ color: palette.muted }}>{member.email}</small></td>
                    <td style={{ padding: "13px 9px" }}>
                      <select aria-label={`Role for ${member.email}`} value={member.role} disabled={busy || member.role === "owner"} onChange={event => void changeRole(member, event.target.value as StaffRole)} style={{ ...inputStyle, minWidth: 150, padding: 8 }}>
                        <option value="owner">Owner (protected)</option>
                        {roleOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
                      </select>
                    </td>
                    <td style={{ padding: "13px 9px" }}><span style={{ background: member.invitation_pending ? "#FFF4DF" : "#EAF5ED", color: member.invitation_pending ? "#805B16" : "#28623A", borderRadius: 20, padding: "6px 9px", fontSize: 10, fontWeight: 800 }}>{member.invitation_pending ? "INVITATION PENDING" : "ACTIVE"}</span></td>
                    <td style={{ padding: "13px 9px", color: palette.muted, whiteSpace: "nowrap" }}>{formattedDate(member.created_at)}</td>
                    <td style={{ padding: "13px 9px" }}>
                      {member.role === "owner" ? <span style={{ color: palette.muted, fontSize: 11 }}>Protected owner</span> :
                        <button type="button" disabled={busy} onClick={() => void deactivate(member)} style={{ border: "1px solid #E8C9C6", background: "#FFF7F6", color: "#963D35", borderRadius: 8, padding: "7px 9px", cursor: "pointer" }}>Deactivate</button>}
                    </td>
                  </tr>)}
                </tbody>
              </table>
            </div>}
        </section>

        <section style={{ ...cardStyle, marginTop: 18 }}>
          <h2 style={{ margin: 0, color: palette.navy, font: "25px Georgia,serif" }}>Recent access activity</h2>
          <p style={{ color: palette.muted, fontSize: 12 }}>Invitations, role changes and deactivations are written to the protected audit log.</p>
          {audit.length === 0 ? <p style={{ color: palette.muted, padding: 12 }}>No staff access changes have been recorded yet.</p> :
            <div style={{ display: "grid", gap: 0 }}>
              {audit.map(item => <div key={item.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 14, padding: "12px 0", borderTop: `1px solid ${palette.line}`, flexWrap: "wrap" }}>
                <div><strong style={{ color: palette.navy }}>{item.target_email}</strong><div style={{ color: palette.muted, fontSize: 11, marginTop: 4 }}>{item.action.replace("_", " ")}{item.role ? ` · ${friendlyRole(item.role)}` : ""}</div></div>
                <small style={{ color: palette.muted }}>{formattedDate(item.created_at)}</small>
              </div>)}
            </div>}
        </section>
      </section>
    </main>
  </StaffAuthGate>;
}
