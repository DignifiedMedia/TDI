# Print checkout, fulfilment and downloadable cover artwork

## Scope

Batch 8 extends the existing Dignified Media print request flow into a paid order lifecycle. The customer still chooses only a published print product and photographs in a delivered gallery. The database validates ownership, active product pricing, photo membership and delivery settings; the client never supplies a payable total.

## Customer print checkout

- A customer creates a print order from selected photographs. The order records the product/price snapshot and the requested collection or delivery option.
- Home delivery is hidden until a studio owner/manager enables it and configures a flat NGN fee in the Operations workspace. That fee is read from the settings row and calculated again by the create_studio_print_order database function, then stored on the order. A customer cannot change the amount or bypass a disabled delivery option.
- The app starts Paystack checkout through customer-purchases using the customer session. The Edge Function calls the service-role-only prepare_studio_print_payment RPC, which locks the customer's print order, reuses a still-valid pending checkout, and prevents repeat taps from creating simultaneous active charges.
- Paystack transaction verification checks the reference, NGN amount, currency, commerce order id, customer id and order type. The server then links the paid commerce order to the print order and marks the print order as paid.
- Customers can resume checkout from the profile for an unpaid order. A successful payment verification is required before the studio can move the order into production.

## Production and delivery controls

- A database trigger blocks the print-order statuses in_production, ready_for_collection, dispatched and delivered unless payment_status = paid. The staff UI also disables those options before payment; the database is authoritative.
- Owners/managers/support staff can record a fulfilment note, courier name, tracking reference, HTTP(S) tracking URL and estimated delivery date. Customers see the saved courier and tracking details in the account experience.
- Dispatch and delivery timestamps are filled automatically when the order enters those statuses.
- This is a manual courier workflow. No third-party carrier API, live shipping-rate quote, label purchase or automated courier booking is included. The fee configured in the admin is a flat studio-set amount.

## Cover artwork

- The studio-cover-assets Storage bucket is private. It accepts JPG, PNG, WebP and PDF files up to 25 MB.
- Studio owners, managers and editors can upload/replace approved artwork against the existing cover templates. The object key is unique; if linking new artwork fails, the uploaded object is removed. The previous object is removed after successful replacement.
- Publication/hiding remains owner/manager-only through set_studio_cover_template_active. Editors can upload assets but cannot publish a template.
- Active assets can be read by customers only when the object path is linked to an active template. The client obtains a five-minute signed download URL rather than a public bucket URL.
- Existing template preview cards remain available when no downloadable asset has been uploaded.

## Staging verification

1. Apply 20261222190000_print_checkout_shipping_cover_assets.sql after the earlier Dignified Media migrations.
2. With delivery disabled, verify the customer cannot select home delivery and the database rejects direct RPC delivery orders.
3. Enable delivery as an owner/manager, set a known fee, then verify the customer sees that fee and the final Paystack amount contains it. Change the configured fee after an order is created and confirm the historical order total and fee snapshot do not change.
4. Confirm an editor cannot change delivery settings or publish/hide cover templates.
5. Create a print order from photos in one of the customer's own delivered galleries. Attempt to use another customer's gallery, a foreign photo id, an inactive product, empty items and over-limit photos; all must be rejected.
6. Check duplicate taps, repeated checkout initialization, expired initialization locks, Paystack initialization failures, a mismatched reference, wrong currency, wrong amount, wrong metadata, payment retries and already-paid orders.
7. Verify an unpaid print order cannot move into production/ready/dispatched/delivered through the UI or direct database update. A verified order can advance, and timestamps are populated for dispatch/delivery.
8. Upload supported and unsupported file types, a file above 25 MB, and a valid artwork file. Check the bucket is private; customer A can download an active template asset but cannot browse another unlinked object; an inactive template asset is not customer-readable.
9. Replace an asset and confirm the old object is removed. Confirm editors can upload but cannot publish, and an owner/manager can hide and republish.
10. Verify the customer can open a five-minute signed download URL and that a missing artwork path displays the preview with no download action.
11. Verify courier name, tracking reference, HTTP(S) tracking URL, estimated delivery, fulfilment notes and delivery/collection details are visible to the customer after staff save them.

## Deployment status and limitations

The migration, Edge Function and app/admin code are committed to the open draft PR. The migration and Edge Function have not been applied to staging or production. Linked Supabase PostgreSQL authentication currently fails with 28P01; staging acceptance must happen before merging or releasing. Configure Paystack server secrets in Supabase Edge Function secrets; never place the Paystack secret in the mobile or admin client. No shipping carrier API is configured.