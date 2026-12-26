# Selling a digital product

No server and no webhooks: a Stripe Payment Link redirects to `functions/shop/download.js`,
which checks the Checkout Session with Stripe and streams the file from R2.

## One-time setup
1. Cloudflare R2: create a private bucket `ncrypt-shop` (no public access).
2. The `FILES` binding is in `wrangler.toml`; nothing to set in the dashboard.
3. Stripe: create a restricted key with read access to Checkout Sessions, PaymentIntents and Charges.
   `wrangler pages secret put STRIPE_KEY --project-name ncrypt-nz --env preview` (test key),
   then again with `--env production` (live key). Redeploy after changing it.

## Per product
1. Upload the ZIP to `ncrypt-shop` under the `key` listed in `PRODUCTS` in `download.js`.
2. Stripe Payment Link: one-time price in NZD, automatic tax off, promotion codes off.
   - Metadata: `sku` = the `PRODUCTS` name (for example `restore-toolkit`).
   - After payment: redirect to `https://ncrypt.nz/shop/download?session_id={CHECKOUT_SESSION_ID}`.
   - Turn on the email receipt in Stripe settings.
3. Put the link URL in the product page `BUY` comment's button and remove `noindex`.

## Before going live
Run a test-mode link against a preview deployment: pay, download, refund, confirm the link stops.
(Preview builds are currently disabled; deploy a preview branch by hand with `wrangler pages deploy`.)

## Deploy
From the repository root, so `functions/` is included:
`sh scripts/build-public.sh && npx wrangler@4 pages deploy public --project-name ncrypt-nz --branch main`

## Free page and email sign-ups
Double opt-in. `functions/shop/free.js` emails a link through the MXroute HTTP API; `functions/shop/confirm.js`
records `optins/<email>.json` and streams `free/who-must-be-responsible.pdf` only after the person presses Confirm.

- Secrets (both environments): `wrangler pages secret put SMTP_USER --project-name ncrypt-nz --env production`,
  then `SMTP_PASSWORD`. Use a dedicated mailbox. Until both are set the form answers "Try again later".
- R2 lifecycle rules delete `pending/` after 7 days and `sent/` after 1 day.
- The list is `optins/` in the R2 dashboard. Only records with `confirmedAt` are confirmed.
  To unsubscribe or delete someone, delete that object. Every email sent must name nCrypt and offer unsubscribe.

## Test
`node --test tests/shop/download.test.mjs tests/shop/free.test.mjs`
