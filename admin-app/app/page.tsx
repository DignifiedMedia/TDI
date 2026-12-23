import { StaffAuthGate } from "./components/StaffAuthGate";
const items = [
  ["Bookings","Calendar, requests and photographer assignments."],
  ["Galleries","Upload and deliver private client galleries."],
  ["Feed & publishing","Publish studio photography and review client contributions."],
  ["Payments","Deposits, balances and verified Paystack records."],
  ["Messages","Client inbox and staff handoff."],
  ["Clients","Profiles and booking history with role-based access."],
  ["Reports","Revenue, unpaid balances and storage usage."]
];
export default function Home() {
  return <StaffAuthGate><main style={{minHeight:"100vh",background:"#f5f6f8",color:"#111318",fontFamily:"Inter,system-ui",display:"grid",gridTemplateColumns:"240px 1fr"}}>
    <aside style={{background:"#101B35",color:"white",padding:28}}>
      <h2 style={{color:"#C8A45D",letterSpacing:3}}>DIGNIFIED</h2><p style={{fontSize:11,letterSpacing:2,color:"#b8c0ce"}}>STAFF WORKSPACE</p>
      <p style={{marginTop:48}}>Overview</p><a href="/operations" style={{display:"block",marginTop:12,color:"#C8A45D",textDecoration:"none",fontWeight:700}}>Studio operations →</a>
      <p>Bookings</p><p>Galleries</p><a href="/feed" style={{display:"block",marginTop:12,color:"#C8A45D",textDecoration:"none",fontWeight:700}}>Feed & publishing →</a><p>Payments</p><p>Messages</p>
      <a href="/settings" style={{display:"block",marginTop:18,color:"#C8A45D",textDecoration:"none",fontWeight:700}}>Settings →</a>
    </aside>
    <section style={{padding:"44px 5vw",maxWidth:1300}}>
      <small style={{letterSpacing:2,color:"#747B89"}}>DIGNIFIED MEDIA STUDIOS · TDI</small>
      <h1 style={{fontFamily:"Georgia,serif",fontWeight:400,fontSize:42,color:"#101B35"}}>Good day.</h1>
      <p style={{color:"#747B89"}}>Your unified operations workspace.</p>
      <div style={{background:"#101B35",color:"white",borderRadius:20,padding:32,margin:"32px 0"}}>
        <small style={{color:"#C8A45D",letterSpacing:2}}>UNIFIED MANAGEMENT</small>
        <h2 style={{fontFamily:"Georgia,serif",fontWeight:400,fontSize:34}}>One workspace. Two brands. One standard.</h2>
        <p style={{color:"#c4cad5",maxWidth:560}}>Manage bookings, client deliveries and institute operations from one secure workspace.</p>
        <a href="/operations" style={{display:"inline-block",marginTop:10,background:"#C8A45D",color:"#101B35",padding:"11px 16px",borderRadius:9,textDecoration:"none",fontWeight:800,fontSize:13}}>Open studio operations →</a>
      </div>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,flexWrap:"wrap"}}><h2 style={{fontFamily:"Georgia,serif",fontWeight:400,color:"#101B35"}}>Phase 1 operations</h2><a href="/settings" style={{background:"#C8A45D",color:"#101B35",padding:"11px 16px",borderRadius:9,textDecoration:"none",fontWeight:800,fontSize:13}}>Open settings →</a></div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:16}}>
        {items.map(([title,desc])=><article key={title} style={{background:"white",border:"1px solid #e2e5ea",borderRadius:14,padding:20}}><h3 style={{color:"#101B35"}}>{title}</h3><p style={{fontSize:13,lineHeight:1.6,color:"#747B89"}}>{desc}</p><small style={{color:"#92743c"}}>Operations module</small></article>)}
      </div>
      <p style={{marginTop:36,fontSize:12,color:"#747B89"}}>TEST WORKSPACE · Client photos are private by default.</p>
    </section>
  </main></StaffAuthGate>;
}
