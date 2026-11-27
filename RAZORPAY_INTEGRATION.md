# Razorpay donation integration

Donations on this Next.js site open Razorpay Checkout. The server creates the order, stores a donation record in MongoDB, and marks the donation successful only after signature verification or a verified webhook.

## Flow

1. The donor enters their details and an amount (₹100 to ₹10,00,000).
2. The browser calls `POST /api/payments/create-order`. The server validates the amount and optional campaign, stores a `PENDING` donation, and creates a Razorpay order. The amount charged is the server value in paise.
3. Razorpay Checkout opens with the public key returned by that API.
4. On success, the browser sends `razorpay_order_id`, `razorpay_payment_id`, and `razorpay_signature` to `POST /api/payments/verify`.
5. The server checks the HMAC signature, fetches the payment from Razorpay, and compares amount, currency, and order id with the stored donation.
6. A successful donation is stored as `SUCCESS`. If it belongs to a campaign, `raisedAmount` and `backersCount` increase once.
7. Closing the checkout calls `POST /api/payments/cancel` and sets `CANCELLED` only while the donation is still `CREATED` or `PENDING`.
8. `POST /api/payments/webhook` accepts `payment.captured`, `order.paid`, and `payment.failed`. Duplicate event ids are ignored. A later failure cannot replace `SUCCESS`.

There is no donor login. The existing dashboard login is browser-only, so donor records are not listed on a public admin page.

Recurring monthly donations are stored as a flag. Razorpay is charged once. Automatic monthly debit needs a Razorpay Subscription plan, which is not configured.

## API

### Create order

`POST /api/payments/create-order`

```json
{
  "amount": 500,
  "donorName": "Asha Rao",
  "donorEmail": "asha@example.com",
  "donorPhone": "9876543210",
  "campaignId": "optional-campaign-id",
  "donationType": "education",
  "anonymous": false,
  "recurring": false,
  "message": "For school kits"
}
```

```json
{
  "success": true,
  "keyId": "rzp_live_...",
  "transactionId": "mongo-id",
  "order": { "id": "order_...", "amount": 50000, "currency": "INR" }
}
```

A matching pending order from the same email, amount, and campaign in the last 15 minutes is reused.

### Verify

`POST /api/payments/verify`

```json
{
  "paymentId": "pay_...",
  "orderId": "order_...",
  "signature": "hmac-hex",
  "transactionId": "mongo-id"
}
```

### Cancel

`POST /api/payments/cancel` with `{ "orderId": "order_..." }`.

### Webhook

`POST /api/payments/webhook`

Razorpay sends `X-Razorpay-Signature`. The route verifies it against the raw body and `RAZORPAY_WEBHOOK_SECRET`.

## Database

Collection `donations`: donor details, amount in rupees and paise, currency, status (`CREATED`, `PENDING`, `SUCCESS`, `FAILED`, `CANCELLED`, `REFUNDED`), Razorpay order id, payment id, method, `signatureVerified`, receipt, campaign reference, timestamps.

Collection `webhookevents`: unique Razorpay event id.

Campaign `raisedAmount` and `backersCount` update only on the first transition to `SUCCESS`.

## Environment

Set these in `.env.local` (see `.env.example`). Do not commit `.env.local`.

- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `NEXT_PUBLIC_RAZORPAY_KEY_ID`
- `RAZORPAY_WEBHOOK_SECRET`
- `MONGODB_URI`

The key secret and webhook secret stay on the server. The checkout key is returned by the create-order API.

## Razorpay dashboard

1. Use the same mode as the keys (these keys are live keys).
2. Webhooks → Add endpoint: `https://YOUR_DOMAIN/api/payments/webhook`
3. Enable `payment.captured`, `payment.failed`, and `order.paid`.
4. Copy the webhook secret into `RAZORPAY_WEBHOOK_SECRET` and redeploy.

Local webhook tests need a public tunnel to that path.

## Files

Created:

- `models/Donation.ts`
- `models/WebhookEvent.ts`
- `lib/razorpay.ts`
- `app/api/payments/webhook/route.ts`
- `app/api/payments/cancel/route.ts`
- `.env.example`
- `.env.local` (local only)

Modified:

- `app/api/payments/create-order/route.ts`
- `app/api/payments/verify/route.ts`
- `lib/payment.ts`
- `app/donation/page.tsx`
- `app/donation/[id]/page.tsx`
- `app/donation/form/page.tsx`
- `.gitignore`

## Production checklist

- Webhook secret is set and the live URL is saved in the Razorpay dashboard.
- `RAZORPAY_KEY_SECRET` is only in the host environment.
- MongoDB allows connections from the host.
- Confirm one live ₹1 or minimum ₹100 payment, then a closed checkout, and confirm the campaign total moves only after verification.
- Rotate any key that was pasted into chat or committed.

## Limits

- No Razorpay subscriptions, refunds, or receipts email.
- QR and receipt-upload dialogs remain on the donations page but are no longer the path used by the main Pay buttons.
- No server-side admin role exists, so the dashboard does not list donor records.
- Live keys charge real money. Razorpay test keys are required for test-mode cards.
