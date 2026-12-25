"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { StaffAuthGate } from "../components/StaffAuthGate";

type Payment = {
  id: string;
  booking_id: string | null;
  amount_kobo: number;
  currency: string;
  status: string;
  provider: string;
  provider_reference: string | null;
  verified_at: string | null;
  created_at: string;
};
type PrintOrder = {
  id: string;
  status: string;
  total_kobo: number;
  currency: string;
  payment_status: string;
  paid_at: string | null;
  created_at: string;
  delivery_method: string;
};

const money = (kobo: number, currency = "NGN") =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 0 }).format(Number(kobo || 0) / 100);
const dateLabel = (value: string | null) => {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not recorded" : date.toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
};
const shell = { minHeight: "100vh", background: "#F6F7F9", color: "#172033", fontFamily: "Inter,system-ui,sans-serif" };
const card = { background: "#FFFFFF", border: "1px solid #E2E5EA", borderRadius: 16, padding: 20 };
const tableStyle = { width: "100%", borderCollapse: "collapse" as const, minWidth: 720, fontSize: 13 };

export default function FinancePage() {
  const supabase = useMemo<SupabaseClient | null>(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url && key ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" }
    }) : null;
  }, []);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [orders, setOrders] = useState<PrintOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshedAt, setRefreshedAt] = useState("");

  const load = useCallback(async () => {
    if (!supabase) {
      setError("Admin Supabase configuration is missing.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const [paymentResult, orderResult] = await Promise.all([
      supabase.from("payments")
        .select("id,booking_id,amount_kobo,currency,status,provider,provider_reference,verified_at,created_at")
        .eq("brand", "studio")
        .order("created_at", { ascending: false })
        .limit(250),
      supabase.from("studio_print_orders")
        .select("id,status,total_kobo,currency,payment_status,paid_at,created_at,delivery_method")
        .order("created_at", { ascending: false })
        .limit(150)
    ]);
    if (paymentResult.error || orderResult.error) {
      setError(paymentResult.error?.message || orderResult.error?.message || "Could not load finance records.");
    } else {
      setPayments((paymentResult.data ?? []) as Payment[]);
      setOrders((orderResult.data ?? []) as PrintOrder[]);
      setRefreshedAt(new Date().toLocaleTimeString("en-NG"));
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => { void load(); }, [load]);

  const paidPayments = payments.filter(payment => payment.status === "success");
  const paidPrintOrders = orders.filter(order => order.payment_status === "paid");
  const paidTotal = paidPayments.reduce((sum, payment) => sum + Number(payment.amount_kobo || 0), 0)
    + paidPrintOrders.reduce((sum, order) => sum + Number(order.total_kobo || 0), 0);

  return <StaffAuthGate brand="studio" allowedRoles={["owner", "manager", "finance"]}>
    <main style={shell}>
      <header style={{ background: "#101D35", color: "#FFFFFF", padding: "22px clamp(18px,5vw,64px)", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
        <div>
          <a href="/" style={{ color: "#D7B66D", textDecoration: "none", letterSpacing: 3, fontWeight: 900 }}>DIGNIFIED MEDIA</a>
          <div style={{ color: "#B8C0CE", fontSize: 11, letterSpacing: 2, marginTop: 6 }}>FINANCE · READ-ONLY WORKSPACE</div>
        </div>
        <nav style={{ display: "flex", gap: 16, fontSize: 13 }}>
          <a href="/" style={{ color: "#FFFFFF", textDecoration: "none" }}>Dashboard</a>
          <a href="/finance" style={{ color: "#D7B66D", textDecoration: "none", fontWeight: 800 }}>Finance</a>
          <a href="/notifications" style={{ color: "#FFFFFF", textDecoration: "none" }}>Notifications</a>
        </nav>
      </header>

      <section style={{ maxWidth: 1240, margin: "0 auto", padding: "34px clamp(16px,4vw,42px) 64px" }}>
        <div style={{ display: "flex", alignItems: "start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
          <div>
            <p style={{ color: "#92743C", letterSpacing: 2, fontSize: 11, fontWeight: 800, marginBottom: 8 }}>PAYMENTS & RECONCILIATION</p>
            <h1 style={{ margin: 0, font: "38px Georgia,serif", color: "#101D35" }}>Finance overview</h1>
            <p style={{ color: "#747B89", lineHeight: 1.6 }}>Review verified studio payments and print-order payment records. This workspace cannot alter payment status.</p>
          </div>
          <button type="button" onClick={() => void load()} disabled={loading} style={{ border: 0, borderRadius: 10, padding: "11px 16px", background: "#101D35", color: "#FFFFFF", fontWeight: 800, cursor: "pointer", opacity: loading ? .6 : 1 }}>Refresh records</button>
        </div>

        {error && <div role="alert" style={{ margin: "18px 0", padding: 13, background: "#FFF0EF", border: "1px solid #EBC9C6", color: "#87342D", borderRadius: 10, fontSize: 13 }}>{error}</div>}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12, margin: "22px 0" }}>
          <article style={card}><small style={{ color: "#747B89" }}>Verified booking payments</small><div style={{ fontSize: 27, fontWeight: 900, color: "#101D35", marginTop: 8 }}>{money(paidPayments.reduce((sum,p)=>sum+Number(p.amount_kobo||0),0))}</div><small style={{ color: "#747B89" }}>{paidPayments.length} records</small></article>
          <article style={card}><small style={{ color: "#747B89" }}>Paid print orders</small><div style={{ fontSize: 27, fontWeight: 900, color: "#101D35", marginTop: 8 }}>{money(paidPrintOrders.reduce((sum,o)=>sum+Number(o.total_kobo||0),0))}</div><small style={{ color: "#747B89" }}>{paidPrintOrders.length} records</small></article>
          <article style={card}><small style={{ color: "#747B89" }}>Combined paid records loaded</small><div style={{ fontSize: 27, fontWeight: 900, color: "#101D35", marginTop: 8 }}>{money(paidTotal)}</div><small style={{ color: "#747B89" }}>Based on the latest loaded records</small></article>
        </div>

        <section style={{ ...card, marginTop: 18 }}>
          <h2 style={{ margin: 0, font: "25px Georgia,serif", color: "#101D35" }}>Booking payments</h2>
          <p style={{ color: "#747B89", fontSize: 12 }}>Payment status and verification time are read from the server's payment ledger. No manual status controls are provided.</p>
          {loading ? <p style={{ color: "#747B89" }}>Loading payment records…</p> : payments.length === 0 ? <p style={{ color: "#747B89" }}>No payment records were returned.</p> :
            <div style={{ overflowX: "auto", marginTop: 14 }}>
              <table style={tableStyle}>
                <thead><tr style={{ textAlign: "left", color: "#747B89", borderBottom: "1px solid #E2E5EA" }}>
                  <th style={{ padding: 10 }}>Amount</th><th style={{ padding: 10 }}>Status</th><th style={{ padding: 10 }}>Provider</th><th style={{ padding: 10 }}>Booking</th><th style={{ padding: 10 }}>Reference</th><th style={{ padding: 10 }}>Verified / created</th>
                </tr></thead>
                <tbody>{payments.map(payment=><tr key={payment.id} style={{ borderBottom: "1px solid #EDF0F3" }}>
                  <td style={{ padding: 11, fontWeight: 800, color: "#101D35" }}>{money(payment.amount_kobo,payment.currency)}</td>
                  <td style={{ padding: 11 }}><span style={{ borderRadius: 20, padding: "5px 8px", fontSize: 10, fontWeight: 800, background: payment.status==="success"?"#EAF5ED":"#F2F3F5", color: payment.status==="success"?"#28623A":"#596170" }}>{payment.status}</span></td>
                  <td style={{ padding: 11 }}>{payment.provider}</td>
                  <td style={{ padding: 11, fontFamily: "monospace" }}>{payment.booking_id ? payment.booking_id.slice(0,8) : "—"}</td>
                  <td style={{ padding: 11, fontFamily: "monospace" }}>{payment.provider_reference || "—"}</td>
                  <td style={{ padding: 11, color: "#747B89" }}>{dateLabel(payment.verified_at || payment.created_at)}</td>
                </tr>)}</tbody>
              </table>
            </div>}
        </section>

        <section style={{ ...card, marginTop: 18 }}>
          <h2 style={{ margin: 0, font: "25px Georgia,serif", color: "#101D35" }}>Print-order payments</h2>
          <p style={{ color: "#747B89", fontSize: 12 }}>This view contains financial and fulfilment status only. Customer delivery addresses and gallery details are not displayed.</p>
          {loading ? <p style={{ color: "#747B89" }}>Loading print-order records…</p> : orders.length === 0 ? <p style={{ color: "#747B89" }}>No print orders were returned.</p> :
            <div style={{ overflowX: "auto", marginTop: 14 }}>
              <table style={tableStyle}>
                <thead><tr style={{ textAlign: "left", color: "#747B89", borderBottom: "1px solid #E2E5EA" }}>
                  <th style={{ padding: 10 }}>Order</th><th style={{ padding: 10 }}>Total</th><th style={{ padding: 10 }}>Payment</th><th style={{ padding: 10 }}>Fulfilment</th><th style={{ padding: 10 }}>Method</th><th style={{ padding: 10 }}>Paid / created</th>
                </tr></thead>
                <tbody>{orders.map(order=><tr key={order.id} style={{ borderBottom: "1px solid #EDF0F3" }}>
                  <td style={{ padding: 11, fontFamily: "monospace" }}>{order.id.slice(0,8)}</td>
                  <td style={{ padding: 11, fontWeight: 800, color: "#101D35" }}>{money(order.total_kobo,order.currency)}</td>
                  <td style={{ padding: 11 }}>{order.payment_status}</td>
                  <td style={{ padding: 11 }}>{order.status.replace(/_/g," ")}</td>
                  <td style={{ padding: 11 }}>{order.delivery_method}</td>
                  <td style={{ padding: 11, color: "#747B89" }}>{dateLabel(order.paid_at || order.created_at)}</td>
                </tr>)}</tbody>
              </table>
            </div>}
        </section>
        <p style={{ textAlign: "right", color: "#747B89", fontSize: 11, marginTop: 18 }}>Read-only finance data · {refreshedAt ? `Updated ${refreshedAt}` : "Awaiting first refresh"}</p>
      </section>
    </main>
  </StaffAuthGate>;
}
