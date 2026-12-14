import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const encoder = new TextEncoder();

function hex(bytes: Uint8Array) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hmacSha512(secret: string, body: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(body))));
}

function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

function response(body: unknown, status = 200) {
  return Response.json(body, { status });
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);

  const paystackKey = Deno.env.get("PAYSTACK_SECRET_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!paystackKey || !supabaseUrl || !serviceKey) {
    return response({ error: "Webhook is not configured" }, 503);
  }

  const rawBody = await req.text();
  const signature = req.headers.get("x-paystack-signature") ?? "";
  const expected = await hmacSha512(paystackKey, rawBody);
  if (!constantTimeEqual(signature.toLowerCase(), expected)) {
    return response({ error: "Invalid webhook signature" }, 401);
  }

  let event: any;
  try { event = JSON.parse(rawBody); } catch { return response({ error: "Invalid JSON" }, 400); }
  if (event?.event !== "charge.success") return response({ received: true, ignored: true });

  const tx = event.data;
  if (
    !tx ||
    tx.status !== "success" ||
    typeof tx.reference !== "string" ||
    !Number.isSafeInteger(Number(tx.amount)) ||
    typeof tx.currency !== "string"
  ) return response({ error: "Invalid successful transaction payload" }, 400);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: payment, error: lookupError } = await admin.from("payments")
    .select("id, booking_id, payer_id, amount_kobo, currency, status, provider_reference")
    .eq("provider", "paystack")
    .eq("provider_reference", tx.reference)
    .maybeSingle();
  if (lookupError) return response({ error: "Could not locate payment" }, 500);
  if (!payment) return response({ received: true, unmatched: true });

  if (
    Number(tx.amount) !== Number(payment.amount_kobo) ||
    tx.currency !== payment.currency ||
    String(tx.metadata?.payment_id ?? "") !== payment.id ||
    String(tx.metadata?.booking_id ?? "") !== String(payment.booking_id) ||
    String(tx.metadata?.user_id ?? "") !== payment.payer_id
  ) return response({ error: "Transaction does not match payment record" }, 409);

  if (payment.status === "success") return response({ received: true, already_processed: true });
  if (payment.status !== "pending") return response({ received: true, ignored: true });

  const verifiedAt = new Date().toISOString();
  const { data: updated, error: updateError } = await admin.from("payments").update({
    status: "success",
    verified_at: verifiedAt,
  }).eq("id", payment.id).eq("status", "pending").select("id").maybeSingle();
  if (updateError) return response({ error: "Could not update payment record" }, 500);

  if (updated && payment.booking_id) {
    const { error: bookingError } = await admin.from("bookings").update({ status: "confirmed" })
      .eq("id", payment.booking_id).eq("status", "requested");
    if (bookingError) return response({ error: "Payment recorded; booking confirmation needs reconciliation" }, 500);
  }

  return response({ received: true, processed: true });
});
