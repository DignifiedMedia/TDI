const workflows = [
  { group: "Dignified Media", title: "Bookings & calendar", detail: "Review new requests, check availability, assign photographers and track session status.", steps: ["Requested", "Confirmed", "Shot", "Editing", "Ready"] },
  { group: "Dignified Media", title: "Public portfolio & campaigns", detail: "Upload approved studio showcase images, write captions and alt text, arrange categories, feature campaigns and publish or unpublish items.", steps: ["Upload showcase image", "Review consent & quality", "Set category and caption", "Feature and publish"] },
  { group: "Dignified Media", title: "Customer reviews", detail: "Collect feedback after completed bookings, inspect pending submissions, moderate content and publish approved ratings.", steps: ["Customer submits", "Pending moderation", "Approve or reject", "Show approved review"] },
  { group: "Dignified Media", title: "Gallery delivery", detail: "Create a private gallery, upload originals and previews, publish delivery and revoke shares.", steps: ["Create gallery", "Upload photos", "Review", "Deliver securely"] },
  { group: "Dignified Media", title: "Payments & archive", detail: "Reconcile Paystack references, review deposits and balances, handle archive retrieval.", steps: ["Pending", "Verified", "Refund review", "Archive request"] },
  { group: "Dignified Media", title: "Client support", detail: "Triage conversations, assign a support agent, respond and record human handoff.", steps: ["New", "Assigned", "Waiting", "Resolved"] },
  { group: "TDI", title: "Academic operations", detail: "Create courses, organize modules and lessons, publish learning materials and manage cohorts.", steps: ["Draft course", "Publish", "Enroll", "Track progress"] },
  { group: "TDI", title: "Student services", detail: "Review enrollment requests, track course completion, manage certificates and student support.", steps: ["Pending", "Active", "Completed", "Certificate"] },
];
const roles = [
  ["Owner", "All approved operations across both brands"],
  ["Manager", "Manage assigned brand operations and staff queues"],
  ["Photographer / Editor", "Studio bookings, assigned galleries and editing delivery"],
  ["Support agent", "Customer conversations and approved client details"],
  ["Institute staff", "TDI courses, enrollments, learning materials and student support"],
];
export default function Home() {
  return <main className="shell">
    <aside className="sidebar"><div className="brand">DIGNIFIED</div><div className="subbrand">UNIFIED STAFF WORKSPACE</div>
      <nav className="nav"><a href="#overview">Overview</a><a href="/support">Customer support inbox</a><a href="/reschedules">Reschedule requests</a><a href="/revisions">Photo revision requests</a><a href="#studio">Studio operations</a><a href="#institute">TDI operations</a><a href="#roles">Access & roles</a><a href="#controls">Security controls</a></nav>
      <div className="sidebarNote">One console · Two brands</div>
    </aside>
    <section className="main">
      <div className="eyebrow">DIGNIFIED MEDIA STUDIOS · THE DIGNIFIED INSTITUTE</div>
      <div className="headingRow"><div><h1>Operations overview</h1><p>One staff workspace with brand-scoped access and clear handoffs.</p></div><span className="status">Foundation build</span></div>
      <section id="overview" className="hero"><small>UNIFIED OPERATIONS</small><h2>One workspace. Two brands. One standard.</h2><p>Staff workflows are grouped by brand. A user's membership determines which queues and records they can access; the interface never grants its own permissions.</p></section>
      <div className="metrics"><article><span>BRAND WORKSPACES</span><strong>02</strong><small>Studio · Institute</small></article><article><span>ROLE PROFILES</span><strong>05</strong><small>Owner, manager and team roles</small></article><article><span>DATA ACCESS</span><strong>Scoped</strong><small>Supabase Row Level Security</small></article></div>
      <section id="studio"><div className="sectionHead"><div><div className="eyebrow">STUDIO</div><h2>Dignified Media workflows</h2></div></div><div className="grid">{workflows.filter(x=>x.group==="Dignified Media").map(x=><Workflow key={x.title} item={x}/>)}</div></section>
      <section id="institute"><div className="eyebrow">INSTITUTE</div><h2>TDI academic workflows</h2><div className="grid">{workflows.filter(x=>x.group==="TDI").map(x=><Workflow key={x.title} item={x}/>)}</div></section>
      <section id="roles"><div className="eyebrow">ACCESS MODEL</div><h2>Role responsibilities</h2><div className="roleList">{roles.map(([role,desc])=><div className="role" key={role}><strong>{role}</strong><span>{desc}</span></div>)}</div></section>
      <section id="controls"><div className="eyebrow">SECURITY & RELEASE</div><h2>Operational safeguards</h2><ul className="safeguards"><li>Staff membership is provisioned by an owner; no self-assigned roles.</li><li>Brand and role checks are enforced by database policies and server functions, not hidden buttons.</li><li>Private galleries use short-lived signed URLs; public share links can expire or be revoked.</li><li>Payment status is written only after server-side Paystack verification.</li><li>Student course materials are delivered through authenticated access checks.</li><li>Audit logs, backups, retention and incident procedures are release gates.</li></ul></section>
      <footer>Live records and staff actions will appear after secure admin authentication and role checks are connected. This page does not display fabricated operational data.</footer>
    </section>
  </main>;
}
function Workflow({item}:{item:{group:string;title:string;detail:string;steps:string[]}}) {
  return <article className="card"><div className="cardGroup">{item.group}</div><h3>{item.title}</h3><p>{item.detail}</p><ol>{item.steps.map((step,i)=><li key={step}><span>{i+1}</span>{step}</li>)}</ol></article>;
}