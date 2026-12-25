import { StaffAuthGate } from "./components/StaffAuthGate";

const allowedStudioRoles = ["owner", "manager", "photographer", "editor", "support_agent", "moderator", "finance"];

const items = [
  ["Customer chats", "Customer conversations, replies and support handoff."],
  ["Orders & bookings", "Shoot requests, appointment details and booking progress."],
  ["Galleries", "Private client deliveries and correction requests."],
  ["Feed & publishing", "Publish studio photography and review client submissions."],
  ["Payments", "Deposits, balances and verified Paystack records."],
  ["Team & access", "Owner-managed staff invitations, roles and access history."]
];

export default function Home() {
  return <StaffAuthGate brand="studio" allowedRoles={allowedStudioRoles}>
    <main style={{ minHeight: "100vh", background: "#f5f6f8", color: "#111318", fontFamily: "Inter,system-ui", display: "grid", gridTemplateColumns: "240px 1fr" }}>
      <aside style={{ background: "#101B35", color: "white", padding: 28 }}>
        <h2 style={{ color: "#D7B66D", letterSpacing: 3 }}>DIGNIFIED MEDIA</h2>
        <p style={{ fontSize: 11, letterSpacing: 2, color: "#b8c0ce" }}>STAFF WORKSPACE</p>
        <p style={{ marginTop: 48 }}>Overview</p>
        <a href="/operations" style={{ display: "block", marginTop: 12, color: "#D7B66D", textDecoration: "none", fontWeight: 700 }}>Chats & orders →</a>
        <a href="/feed" style={{ display: "block", marginTop: 12, color: "#D7B66D", textDecoration: "none", fontWeight: 700 }}>Feed & publishing →</a>
        <a href="/finance" style={{ display: "block", marginTop: 12, color: "#D7B66D", textDecoration: "none", fontWeight: 700 }}>Finance →</a>
        <a href="/team" style={{ display: "block", marginTop: 12, color: "#D7B66D", textDecoration: "none", fontWeight: 700 }}>Team & access →</a>
        <a href="/settings" style={{ display: "block", marginTop: 18, color: "#D7B66D", textDecoration: "none", fontWeight: 700 }}>Settings →</a>
      </aside>

      <section style={{ padding: "44px 5vw", maxWidth: 1300 }}>
        <small style={{ letterSpacing: 2, color: "#747B89" }}>DIGNIFIED MEDIA STUDIOS · OWNER & STAFF</small>
        <h1 style={{ fontFamily: "Georgia,serif", fontWeight: 400, fontSize: 42, color: "#101B35" }}>Your studio control centre.</h1>
        <p style={{ color: "#747B89" }}>Customer conversations, shoot orders and studio work in one secure workspace.</p>

        <div style={{ background: "#101B35", color: "white", borderRadius: 20, padding: 32, margin: "32px 0" }}>
          <small style={{ color: "#D7B66D", letterSpacing: 2 }}>DIGNIFIED MEDIA OPERATIONS</small>
          <h2 style={{ fontFamily: "Georgia,serif", fontWeight: 400, fontSize: 34 }}>One studio. One standard.</h2>
          <p style={{ color: "#c4cad5", maxWidth: 560 }}>Serve customers, coordinate photography jobs and keep every team member within their assigned responsibilities.</p>
          <a href="/operations" style={{ display: "inline-block", marginTop: 10, background: "#D7B66D", color: "#101B35", padding: "11px 16px", borderRadius: 9, textDecoration: "none", fontWeight: 800, fontSize: 13 }}>Open studio operations →</a>
          <a href="/team" style={{ display: "inline-block", marginTop: 10, marginLeft: 10, border: "1px solid #D7B66D", color: "#D7B66D", padding: "10px 15px", borderRadius: 9, textDecoration: "none", fontWeight: 800, fontSize: 13 }}>Manage team →</a>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <h2 style={{ fontFamily: "Georgia,serif", fontWeight: 400, color: "#101B35" }}>Studio workspace</h2>
          <a href="/settings" style={{ background: "#D7B66D", color: "#101B35", padding: "11px 16px", borderRadius: 9, textDecoration: "none", fontWeight: 800, fontSize: 13 }}>Open settings →</a>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 16 }}>
          {items.map(([title, desc]) => <article key={title} style={{ background: "white", border: "1px solid #e2e5ea", borderRadius: 14, padding: 20 }}>
            <h3 style={{ color: "#101B35" }}>{title}</h3>
            <p style={{ fontSize: 13, lineHeight: 1.6, color: "#747B89" }}>{desc}</p>
            <small style={{ color: "#92743c" }}>Dignified Media module</small>
          </article>)}
        </div>
        <p style={{ marginTop: 36, fontSize: 12, color: "#747B89" }}>SECURE STUDIO WORKSPACE · CLIENT PHOTOS ARE PRIVATE BY DEFAULT.</p>
      </section>
    </main>
  </StaffAuthGate>;
}
