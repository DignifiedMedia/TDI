# Paystack integration setup

The payment endpoints are deliberately committed without credentials. No Paystack secret belongs in Git, app configuration, or a mobile build.

## Supabase secrets

In the Supabase project used by the app, add this Edge Function secret:

- `PAYSTACK_SECRET_KEY` — the Paystack **test** secret key for staging, then the live secret key only after a successful test cycle.

Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to the existing function runtime. Keep the service-role key server-side only.

## Deploy

Deploy these functions to the **staging** Supabase project first:

- `paystack-payments` with JWT verification enabled.
- `paystack-webhook` with platform JWT verification disabled; the handler validates Paystack's `x-paystack-signature` HMAC-SHA512 header against the raw request body.

Configure the Paystack webhook URL to:

`https://<STAGING_PROJECT_REF>.supabase.co/functions/v1/paystack-webhook`

Do not deploy to the live TDI project until staging has been selected and the owner approves the production deployment.

## Client contract

Invoke `paystack-payments` with the signed-in user's Supabase session:

Initialize:
```json
{ "action": "initialize", "booking_id": "<booking UUID>" }
```

The response contains `payment_id`, `reference`, `authorization_url`, `amount_kobo`, and `currency`. Open the returned authorization URL using the system browser; never collect card details in the app.

Verify after checkout:
```json
{ "action": "verify", "payment_id": "<payment UUID>", "reference": "<Paystack reference>" }
```

The client must treat the server's verified response as authoritative, not a browser redirect or client-side success callback. The webhook is the server-to-server backup confirmation path.

## Payment safety

- Amounts are read from the server-owned booking row, never accepted from the app.
- Currency is NGN and amounts are integer kobo.
- The provider transaction is verified server-to-server and checked against payment ID, booking ID, user ID, amount, currency and reference.
- Only verified payments are marked successful.
- A successful deposit moves a still-requested booking to confirmed.
- The integration currently supports a single deposit/full amount transaction per booking; installment schedules, refunds, chargebacks and reconciliation workflows require separate product decisions and tests.
- Card, bank transfer and OPay availability is controlled by the Paystack merchant account and checkout configuration; the app must not promise a channel until it is confirmed in the merchant dashboard.
