import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function paystackRequest(path: string, secret: string, init?: RequestInit) {
  const response = await fetch(`https://api.paystack.co${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${secret}`,
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });
  const data = await response.json().catch(() => null);
  return { response, data };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const paystackKey = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey || !paystackKey) {
    return reply({ error: "Payment service is not configured. Contact the administrator." }, 503);
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return reply({ error: "Authentication required" }, 401);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: authData, error: authError } = await userClient.auth.getUser();
  const user = authData?.user;
  if (authError || !user) return reply({ error: "Invalid or expired session" }, 401);

  let body: { action?: string; booking_id?: string; payment_id?: string; reference?: string };
  try { body = await req.json(); } catch { return reply({ error: "Invalid JSON body" }, 400); }

  if (body.action === "initialize") {
    if (!isUuid(body.booking_id)) return reply({ error: "A valid booking_id is required" }, 400);

    const { data: booking, error: bookingError } = await userClient
      .from("bookings")
      .select("id, client_id, brand, total_kobo, deposit_due_kobo, status")
      .eq("id", body.booking_id)
      .eq("client_id", user.id)
      .single();
    if (bookingError || !booking) return reply({ error: "Booking not found" }, 404);
    if (booking.status === "cancelled") return reply({ error: "Cancelled bookings cannot be paid" }, 409);
    if (booking.brand !== "studio") return reply({ error: "This payment flow is only for Dignified Media studio bookings" }, 409);

    const amount = Number(booking.deposit_due_kobo || booking.total_kobo);
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      return reply({ error: "Booking has no payable amount. Contact the studio." }, 409);
    }
    if (!user.email) return reply({ error: "Your account needs an email address to pay" }, 400);

    const { data: completedPayments, error: completedError } = await userClient
      .from("payments")
      .select("id")
      .eq("booking_id", booking.id)
      .eq("payer_id", user.id)
      .eq("provider", "paystack")
      .eq("status", "success")
      .limit(1);
    if (completedError) return reply({ error: "Could not check booking payment status" }, 500);
    if (completedPayments?.length) return reply({ error: "This booking already has a verified payment" }, 409);

    const { data: payment, error: insertError } = await admin.from("payments").insert({
      booking_id: booking.id,
      payer_id: user.id,
      brand: booking.brand,
      amount_kobo: amount,
      currency: "NGN",
      status: "pending",
      provider: "paystack",
    }).select("id").single();
    if (insertError || !payment) return reply({ error: "Could not create payment record" }, 500);

    const { response: initResponse, data: init } = await paystackRequest(
      "/transaction/initialize",
      paystackKey,
      {
        method: "POST",
        body: JSON.stringify({
          email: user.email,
          amount: String(amount),
          currency: "NGN",
          metadata: { payment_id: payment.id, booking_id: booking.id, user_id: user.id },
        }),
      },
    );
    if (!initResponse.ok || !init?.status || !init?.data?.reference || !init?.data?.authorization_url) {
      await admin.from("payments").update({ status: "failed" }).eq("id", payment.id).eq("status", "pending");
      return reply({ error: "Payment provider could not initialize the transaction" }, 502);
    }

    const { error: updateError } = await admin.from("payments")
      .update({ provider_reference: init.data.reference })
      .eq("id", payment.id)
      .eq("status", "pending");
    if (updateError) return reply({ error: "Could not save payment reference" }, 500);

    return reply({
      payment_id: payment.id,
      reference: init.data.reference,
      authorization_url: init.data.authorization_url,
      amount_kobo: amount,
      currency: "NGN",
    });
  }

  if (body.action === "verify") {
    if (!isUuid(body.payment_id) || typeof body.reference !== "string" || body.reference.length < 8 || body.reference.length > 120) {
      return reply({ error: "A valid payment_id and reference are required" }, 400);
    }

    const { data: payment, error: paymentError } = await userClient.from("payments")
      .select("id, booking_id, payer_id, amount_kobo, currency, status, provider_reference")
      .eq("id", body.payment_id)
      .eq("payer_id", user.id)
      .eq("provider", "paystack")
      .single();
    if (paymentError || !payment) return reply({ error: "Payment not found" }, 404);
    if (payment.provider_reference !== body.reference) return reply({ error: "Payment reference mismatch" }, 400);
    if (payment.status === "success") return reply({ status: "success", already_verified: true });
    if (payment.status !== "pending") return reply({ error: "This payment is no longer pending" }, 409);

    const { response: verifyResponse, data: verified } = await paystackRequest(
      `/transaction/verify/${encodeURIComponent(body.reference)}`,
      paystackKey,
    );
    if (!verifyResponse.ok || !verified?.status || !verified?.data) {
      return reply({ error: "Could not verify transaction with payment provider" }, 502);
    }

    const tx = verified.data;
    if (
      tx.status !== "success" ||
      Number(tx.amount) !== Number(payment.amount_kobo) ||
      tx.currency !== payment.currency ||
      tx.reference !== payment.provider_reference ||
      String(tx.metadata?.payment_id ?? "") !== payment.id ||
      String(tx.metadata?.booking_id ?? "") !== String(payment.booking_id) ||
      String(tx.metadata?.user_id ?? "") !== user.id
    ) return reply({ error: "Transaction details do not match this payment" }, 409);

    const verifiedAt = new Date().toISOString();
    const { data: updatedPayment, error: updateError } = await admin.from("payments").update({
      status: "success",
      verified_at: verifiedAt,
    }).eq("id", payment.id).eq("status", "pending").select("id").maybeSingle();
    if (updateError) return reply({ error: "Payment verified but its record could not be updated" }, 500);
    if (!updatedPayment) {
      const { data: latest } = await admin.from("payments").select("status").eq("id", payment.id).maybeSingle();
      if (latest?.status !== "success") return reply({ error: "Payment state changed; contact support before retrying" }, 409);
    }

    if (payment.booking_id) {
      await admin.from("bookings").update({ status: "confirmed" })
        .eq("id", payment.booking_id).eq("status", "requested");
    }
    return reply({ status: "success", payment_id: payment.id, verified_at: verifiedAt });
  }

  return reply({ error: "Unsupported action" }, 400);
});
