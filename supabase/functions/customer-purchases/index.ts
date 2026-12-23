import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!jwt) return reply({ error: "Authentication required" }, 401);
    const url = Deno.env.get("SUPABASE_URL");
    const anon = Deno.env.get("SUPABASE_ANON_KEY");
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const paystackKey = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!url || !anon || !service || !paystackKey) return reply({ error: "Payment service is not configured" }, 503);

    const userClient = createClient(url, anon, { global: { headers: { Authorization: `Bearer ${jwt}` } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: auth, error: authError } = await userClient.auth.getUser(jwt);
    if (authError || !auth.user) return reply({ error: "Invalid session" }, 401);
    if (!auth.user.email) return reply({ error: "Your account needs an email address to pay" }, 400);
    const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const input = await req.json().catch(() => ({}));

    if (input.action === "initialize_booking_deposit") {
      const bookingId = typeof input.booking_id === "string" ? input.booking_id : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(bookingId)) {
        return reply({ error: "A valid booking_id is required" }, 400);
      }
      const { data: booking, error: bookingError } = await userClient.from("bookings")
        .select("id,client_id,brand,status,deposit_due_kobo").eq("id", bookingId)
        .eq("client_id", auth.user.id).eq("brand", "studio").maybeSingle();
      if (bookingError || !booking) return reply({ error: "Booking not found for this account" }, 404);
      if (booking.status !== "confirmed") return reply({ error: "The studio must confirm this booking before a deposit can be paid" }, 409);
      const amount = Number(booking.deposit_due_kobo);
      if (!Number.isSafeInteger(amount) || amount <= 0) return reply({ error: "No deposit is currently due for this booking" }, 409);
      const { data: paid, error: paidLookupError } = await admin.from("payments").select("id")
        .eq("booking_id", bookingId).eq("payer_id", auth.user.id).eq("status", "success").limit(1).maybeSingle();
      if (paidLookupError) return reply({ error: "Could not check the booking payment status" }, 500);
      if (paid) return reply({ error: "A deposit has already been recorded for this booking" }, 409);

      const { data: payment, error: paymentError } = await admin.from("payments").insert({
        booking_id: bookingId, payer_id: auth.user.id, brand: "studio",
        amount_kobo: amount, currency: "NGN", status: "pending", provider: "paystack"
      }).select("id").single();
      if (paymentError || !payment) return reply({ error: "Could not create the deposit payment record" }, 500);

      const response = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: { Authorization: `Bearer ${paystackKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          email: auth.user.email, amount: String(amount), currency: "NGN",
          metadata: { payment_id: payment.id, booking_id: bookingId, user_id: auth.user.id, payment_kind: "booking_deposit" }
        })
      });
      const init = await response.json().catch(() => null);
      if (!response.ok || !init?.status || !init?.data?.reference || !init?.data?.authorization_url) {
        await admin.from("payments").update({ status: "failed" }).eq("id", payment.id);
        return reply({ error: "Paystack could not initialize the deposit transaction" }, 502);
      }
      const { error: referenceError } = await admin.from("payments").update({ provider_reference: init.data.reference }).eq("id", payment.id);
      if (referenceError) return reply({ error: "Could not save the deposit payment reference" }, 500);
      return reply({
        payment_id: payment.id, reference: init.data.reference,
        authorization_url: init.data.authorization_url, amount_kobo: amount, currency: "NGN"
      });
    }

    if (input.action === "initialize_print_order") {
      const printOrderId = typeof input.print_order_id === "string" ? input.print_order_id : "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(printOrderId)) {
        return reply({ error: "A valid print_order_id is required" }, 400);
      }
      const { data: preparedRows, error: prepareError } = await admin.rpc("prepare_studio_print_payment", {
        p_user_id: auth.user.id,
        p_print_order_id: printOrderId
      });
      const prepared = Array.isArray(preparedRows) ? preparedRows[0] : preparedRows;
      if (prepareError || !prepared) return reply({ error: "The print order could not be prepared for payment" }, 409);
      const amount = Number(prepared.amount_kobo);
      if (!Number.isSafeInteger(amount) || amount <= 0) return reply({ error: "The print order has an invalid payable total" }, 409);
      if (prepared.preparation_in_progress) {
        return reply({ error: "A payment checkout is already being prepared. Refresh and try again shortly." }, 409);
      }
      if (prepared.provider_reference && prepared.authorization_url) {
        return reply({
          order_id: prepared.order_id, reference: prepared.provider_reference,
          authorization_url: prepared.authorization_url, amount_kobo: amount, currency: "NGN"
        });
      }

      const response = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: { Authorization: `Bearer ${paystackKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          email: auth.user.email, amount: String(amount), currency: "NGN",
          metadata: {
            order_id: prepared.order_id, order_type: "studio_print_order",
            print_order_id: printOrderId, user_id: auth.user.id
          }
        })
      });
      const init = await response.json().catch(() => null);
      if (!response.ok || !init?.status || !init?.data?.reference || !init?.data?.authorization_url) {
        await admin.from("commerce_orders").update({ status: "failed" })
          .eq("id", prepared.order_id).eq("status", "pending");
        await admin.from("studio_print_orders").update({ payment_status: "failed" })
          .eq("id", printOrderId).eq("user_id", auth.user.id).eq("payment_order_id", prepared.order_id);
        return reply({ error: "Paystack could not initialize the print payment" }, 502);
      }
      const { error: referenceError } = await admin.from("commerce_orders").update({
        provider_reference: init.data.reference,
        authorization_url: init.data.authorization_url,
        checkout_claimed_at: null
      }).eq("id", prepared.order_id).eq("status", "pending");
      if (referenceError) {
        await admin.from("commerce_orders").update({ status: "failed" })
          .eq("id", prepared.order_id).eq("status", "pending");
        await admin.from("studio_print_orders").update({ payment_status: "failed" })
          .eq("id", printOrderId).eq("user_id", auth.user.id).eq("payment_order_id", prepared.order_id);
        return reply({ error: "Could not save the print payment reference" }, 500);
      }
      return reply({
        order_id: prepared.order_id, reference: init.data.reference,
        authorization_url: init.data.authorization_url, amount_kobo: amount, currency: "NGN"
      });
    }

    if (input.action === "initialize") {
      const orderType = input.order_type;
      if (orderType !== "archive_retrieval" && orderType !== "storage_subscription") return reply({ error: "Unsupported order type" }, 400);
      let amount = 0;
      let archiveId: string | null = null;
      let planId: string | null = null;
      if (orderType === "archive_retrieval") {
        archiveId = typeof input.archive_request_id === "string" ? input.archive_request_id : null;
        if (!archiveId) return reply({ error: "archive_request_id is required" }, 400);
        const { data: request, error } = await userClient.from("archive_retrieval_requests")
          .select("id,status,quoted_amount_kobo").eq("id", archiveId).single();
        if (error || !request) return reply({ error: "Archive request not found" }, 404);
        if (request.status !== "quoted" || !request.quoted_amount_kobo) return reply({ error: "This request has no payable quote yet" }, 409);
        amount = Number(request.quoted_amount_kobo);
      } else {
        planId = typeof input.storage_plan_id === "string" ? input.storage_plan_id : null;
        if (!planId) return reply({ error: "storage_plan_id is required" }, 400);
        const { data: plan, error } = await userClient.from("storage_plans")
          .select("id,price_kobo").eq("id", planId).eq("is_active", true).single();
        if (error || !plan) return reply({ error: "Storage plan is unavailable" }, 404);
        amount = Number(plan.price_kobo);
      }
      if (!Number.isSafeInteger(amount) || amount <= 0) return reply({ error: "Invalid payable amount" }, 409);

      const { data: order, error: insertError } = await admin.from("commerce_orders").insert({
        user_id: auth.user.id, order_type: orderType, archive_request_id: archiveId,
        storage_plan_id: planId, amount_kobo: amount, currency: "NGN", status: "pending"
      }).select("id").single();
      if (insertError || !order) return reply({ error: "Could not create purchase record" }, 500);

      const response = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: { Authorization: `Bearer ${paystackKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email: auth.user.email, amount: String(amount), currency: "NGN", metadata: { order_id: order.id, order_type: orderType, user_id: auth.user.id } })
      });
      const init = await response.json().catch(() => null);
      if (!response.ok || !init?.status || !init?.data?.reference || !init?.data?.authorization_url) {
        await admin.from("commerce_orders").update({ status: "failed" }).eq("id", order.id);
        return reply({ error: "Payment provider could not initialize the transaction" }, 502);
      }
      const { error: refError } = await admin.from("commerce_orders").update({ provider_reference: init.data.reference }).eq("id", order.id);
      if (refError) return reply({ error: "Could not save payment reference" }, 500);
      return reply({ order_id: order.id, reference: init.data.reference, authorization_url: init.data.authorization_url, amount_kobo: amount, currency: "NGN" });
    }

    if (input.action === "verify_booking_deposit") {
      const paymentId = typeof input.payment_id === "string" ? input.payment_id : "";
      const reference = typeof input.reference === "string" ? input.reference : "";
      if (!paymentId || !reference) return reply({ error: "payment_id and reference are required" }, 400);
      const { data: payment, error: paymentError } = await admin.from("payments")
        .select("id,booking_id,payer_id,brand,amount_kobo,currency,status,provider_reference")
        .eq("id", paymentId).eq("payer_id", auth.user.id).eq("brand", "studio").single();
      if (paymentError || !payment) return reply({ error: "Deposit payment not found" }, 404);
      if (payment.provider_reference !== reference) return reply({ error: "Payment reference mismatch" }, 400);
      if (payment.status === "success") {
        return reply({ status: "success", payment_id: payment.id, booking_id: payment.booking_id });
      }
      if (payment.status !== "pending") {
        return reply({ error: "This deposit payment is not in a payable state" }, 409);
      }
      {
        const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
          headers: { Authorization: `Bearer ${paystackKey}` }
        });
        const verified = await response.json().catch(() => null);
        const tx = verified?.data;
        if (!response.ok || !verified?.status || !tx || tx.status !== "success" ||
          Number(tx.amount) !== Number(payment.amount_kobo) || tx.currency !== payment.currency ||
          tx.reference !== payment.provider_reference ||
          String(tx.metadata?.payment_id ?? "") !== payment.id ||
          String(tx.metadata?.booking_id ?? "") !== payment.booking_id ||
          String(tx.metadata?.user_id ?? "") !== auth.user.id ||
          String(tx.metadata?.payment_kind ?? "") !== "booking_deposit") {
          return reply({ error: "Transaction details do not match this booking deposit" }, 409);
        }
        const { data: updatedPayment, error: updateError } = await admin.from("payments").update({
          status: "success", verified_at: new Date().toISOString()
        }).eq("id", payment.id).eq("status", "pending").select("id").maybeSingle();
        if (updateError) return reply({ error: "Payment verified but deposit record could not be updated" }, 500);
        if (!updatedPayment) {
          const { data: currentPayment, error: reloadError } = await admin.from("payments")
            .select("status").eq("id", payment.id).single();
          if (reloadError || currentPayment?.status !== "success") {
            return reply({ error: "Deposit payment status changed; please refresh and verify again" }, 409);
          }
        }
      }
      return reply({ status: "success", payment_id: payment.id, booking_id: payment.booking_id });
    }

    if (input.action === "verify") {
      const orderId = typeof input.order_id === "string" ? input.order_id : "";
      const reference = typeof input.reference === "string" ? input.reference : "";
      if (!orderId || !reference) return reply({ error: "order_id and reference are required" }, 400);
      const { data: order, error } = await admin.from("commerce_orders")
        .select("id,user_id,order_type,archive_request_id,storage_plan_id,print_order_id,amount_kobo,currency,status,provider_reference")
        .eq("id", orderId).eq("user_id", auth.user.id).single();
      if (error || !order) return reply({ error: "Purchase not found" }, 404);
      if (order.provider_reference !== reference) return reply({ error: "Payment reference mismatch" }, 400);
      if (order.status !== "paid") {
        const response = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, { headers: { Authorization: `Bearer ${paystackKey}` } });
        const verified = await response.json().catch(() => null);
        const tx = verified?.data;
        if (!response.ok || !verified?.status || !tx || tx.status !== "success" ||
          Number(tx.amount) !== Number(order.amount_kobo) || tx.currency !== order.currency ||
          tx.reference !== order.provider_reference || String(tx.metadata?.order_id ?? "") !== order.id ||
          String(tx.metadata?.user_id ?? "") !== auth.user.id || String(tx.metadata?.order_type ?? "") !== order.order_type ||
          (order.order_type === "studio_print_order" && String(tx.metadata?.print_order_id ?? "") !== order.print_order_id)) {
          return reply({ error: "Transaction details do not match this purchase" }, 409);
        }
        const { data: paidOrder, error: paidError } = await admin.from("commerce_orders")
          .update({ status: "paid", paid_at: new Date().toISOString() })
          .eq("id", order.id).eq("status", "pending").select("id").maybeSingle();
        if (paidError) return reply({ error: "Payment verified but order could not be updated" }, 500);
        if (!paidOrder) {
          const { data: currentOrder, error: reloadError } = await admin.from("commerce_orders")
            .select("status").eq("id", order.id).eq("user_id", auth.user.id).single();
          if (reloadError || currentOrder?.status !== "paid") {
            return reply({ error: "Purchase status changed; refresh and verify again" }, 409);
          }
        }
      }

      if (order.order_type === "archive_retrieval" && order.archive_request_id) {
        const { error: archiveError } = await admin.from("archive_retrieval_requests")
          .update({ status: "paid", payment_order_id: order.id, updated_at: new Date().toISOString() })
          .eq("id", order.archive_request_id).eq("user_id", auth.user.id);
        if (archiveError) return reply({ error: "Payment recorded; archive status update is pending" }, 500);
      }
      if (order.order_type === "storage_subscription" && order.storage_plan_id) {
        const { data: plan, error: planError } = await admin.from("storage_plans")
          .select("billing_interval_days").eq("id", order.storage_plan_id).single();
        if (planError || !plan) return reply({ error: "Payment recorded; subscription activation is pending" }, 500);
        const start = new Date();
        const end = new Date(start.getTime() + Number(plan.billing_interval_days) * 86400000);
        const { error: subError } = await admin.from("storage_subscriptions").upsert({
          user_id: auth.user.id, plan_id: order.storage_plan_id, order_id: order.id,
          status: "active", started_at: start.toISOString(), ends_at: end.toISOString()
        }, { onConflict: "order_id", ignoreDuplicates: true });
        if (subError) return reply({ error: "Payment recorded; subscription activation is pending" }, 500);
      }
      if (order.order_type === "studio_print_order" && order.print_order_id) {
        const { data: printOrder, error: printError } = await admin.from("studio_print_orders")
          .update({ payment_status: "paid", paid_at: new Date().toISOString() })
          .eq("id", order.print_order_id).eq("user_id", auth.user.id).eq("payment_order_id", order.id)
          .select("id").maybeSingle();
        if (printError) return reply({ error: "Payment recorded; print order activation is pending" }, 500);
        if (!printOrder) {
          const { data: currentPrint, error: reloadPrintError } = await admin.from("studio_print_orders")
            .select("payment_status,payment_order_id")
            .eq("id", order.print_order_id).eq("user_id", auth.user.id).single();
          if (reloadPrintError || currentPrint?.payment_status !== "paid" || currentPrint?.payment_order_id !== order.id) {
            return reply({ error: "Payment recorded; print order activation is pending" }, 500);
          }
        }
      }
      return reply({ status: "success", order_id: order.id });
    }
    return reply({ error: "Unsupported action" }, 400);
  } catch (error) {
    console.error("customer-purchases failed", error);
    return reply({ error: "Unable to process purchase" }, 500);
  }
});
