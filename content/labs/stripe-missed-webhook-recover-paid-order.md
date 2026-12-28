---
title: 'Recovering a paid Stripe order after a missed webhook'
slug: stripe-missed-webhook-recover-paid-order
description: 'A customer paid, Stripe says complete, your database says pending. Here''s how to recover a paid order safely with a reconcile job, not a webhook replay.'
date: 2026-12-29
author: nCrypt Labs
category: Reliability
tags:
  - Stripe
  - Webhooks
  - Payments
  - Ecommerce
  - Reconciliation
status: published
---

## Setup

I keep hearing a version of this from people who run small online shops: the customer says they paid, the payment provider agrees, and the order screen is still cheerfully showing "pending".

I've seen the same shape of problem in my own test work, which is where the rest of this post comes from. A paid order that your system doesn't know is paid is the worst kind of bug: the money is real, the customer is happy, and the only unhappy party is your fulfilment code.

## The problem: "paid" lives in two places

The wrong assumption is that your database is the source of truth for payment. It isn't. Stripe is. Your database holds a **pending order** and a hope that a webhook will arrive and flip it to paid.

Webhooks go missing for boring reasons:

- your endpoint was down, restarting or crashed mid-request;
- the event reached the wrong place;
- the event arrived but your handler rejected it (bad signature, unknown session, version mismatch);
- the customer closed the tab before the success page, so nothing else nudged the order along.

My own version was the "wrong place" flavour, and it was a good one. I was running a test checkout in a sandboxed Stripe account. The test payment went through (paid, complete, test mode, the right amount). The order stayed pending. When I looked, the app server that should have received the webhook wasn't even running any more. Fine. Then the evidence got stranger:

- the **same Stripe event** had been recorded twice, about four minutes apart, in two *different* databases;
- one database had processed it and fulfilled an order;
- the other had logged it as `ignored: unknown session`, because it had never created that checkout session;
- a **third stack I hadn't started** (a web server, a worker and a listener, no API version pinned) turned out to have been running on one of those databases. None of my scripts had launched it. I still don't know what did, which is a sentence I'd rather not write in a post about operations.

Why did it cross over? Two things combined. The Stripe CLI's `listen` command forwards to a **fixed local URL**, so whichever server happens to hold that port gets the event. And the signing secret it prints is stable across restarts (Stripe's docs say it won't change), so any stack configured with it happily accepts the events.
```bash
# forwards every event to ONE fixed local URL, whoever owns the port
stripe listen --forward-to localhost:3000/webhooks/stripe

# print the signing secret it will use (stable across restarts)
stripe listen --print-secret

# before you start a listener: who owns the port right now?
ss -ltnp | grep ':3000'
```

The one thing that behaved perfectly was the `unknown session` check. The wrong database refused to fulfil a session it didn't own. That refusal is the reason I had a pending order to recover instead of a mess to untangle. Keep that check.

## The fix: ask Stripe, don't replay the event

Your first instinct will be "replay the webhook". Resist it. A replay re-runs your handler against whatever state your system is in now, and if you don't yet know *why* it failed, you can bury the evidence or double-fulfil.

Do this instead.

### 1. Freeze and preserve

Stop creating new checkouts. Stop taking test payments "just to see". Take a database dump and keep the logs. In my case, I paused everything and snapshotted both databases before touching anything.

### 2. Ask Stripe what is true

Retrieve the Checkout Session directly from Stripe (`GET /v1/checkout/sessions/{id}`, expanding `line_items`). Don't trust the webhook, the success redirect or your own table. You want `payment_status: paid`, `status: complete`, the right mode, amount, currency and a payment intent. The payment intent is only present in payment mode.
```bash
curl -sG https://api.stripe.com/v1/checkout/sessions/<session-id> \
  -u "$STRIPE_SECRET_KEY:" \
  -d "expand[]=line_items" \
  | jq '{id, mode, status, payment_status, currency, amount_total,
         client_reference_id, metadata, payment_intent,
         items: [.line_items.data[] | {price: .price.id, qty: .quantity}]}'
```

### 3. Fulfil only if every check passes

A good reconcile job checks all of these, and refuses (with a reason, leaving the order unchanged) if any fail. Sketched in Python (illustrative, not our production code):
```python
def check_session(order, s):
    """Return a refusal reason, or None if the session may fulfil the order."""
    if s["id"] != order.stripe_session_id:       return "session id mismatch"
    if s["mode"] != "payment":                   return "not a payment session"
    if s.get("client_reference_id") != order.id: return "order id mismatch"
    if s["metadata"].get("sku") != order.sku:    return "sku mismatch"
    if s["livemode"] != order.livemode:          return "live/test mismatch"
    if s["currency"] != order.currency:          return "currency mismatch"
    if s["amount_total"] != order.amount_minor:  return "amount mismatch"
    items = s["line_items"]["data"]
    if len(items) != 1 or items[0]["quantity"] != 1 \
       or items[0]["price"]["id"] != order.price_id:
        return "unexpected line items"
    if s["payment_status"] != "paid" or s["status"] != "complete":
        return "not paid and complete"
    return None
```

The table below is the same list in plain words.


| Check | Why it matters |
|---|---|
| Session id equals the one stored on the order | Ownership: this is your "wrong database" guard |
| `mode` is `payment` | You're not fulfilling a subscription or setup session by accident |
| Order id in client reference and metadata matches | Stops one customer's payment unlocking another's order |
| Product/SKU in metadata matches the order | Same, for products |
| Live vs test mode matches the order | Test payments must not fulfil live orders, and vice versa |
| Currency and amount match | Catches tampered or mispriced sessions |
| Exactly one line item, right price id, quantity 1 | No surprise baskets |
| `payment_status` paid, `status` complete | The actual point |

### 4. Know your blast radius before you run it

My reconcile command has **no per-order targeting**. It sweeps everything: every paid order without an entitlement, every pending order older than a threshold, and unprocessed events older than half an hour. So before running it, I had to establish that exactly one order was eligible. Use the dry-run mode (it makes read-only Stripe calls and writes nothing to the database) and insist on the counts you expect: one paid-without-entitlement, zero stuck events, zero mismatches, zero provider errors. Anything else, stop.

### 5. Snapshot before, apply once, snapshot after

Take a before snapshot of order, event, entitlement, download token and delivery rows. Apply. Take an after snapshot and diff.
```bash
snap() {   # snap <label>
  for t in orders webhook_events entitlements download_tokens deliveries; do
    psql "$DB_URL" -Atc "SELECT * FROM $t ORDER BY 1" > "snap-$1-$t.txt"
  done
}
snap before
./reconcile --apply          # approved run only
snap after
diff -ru <(cat snap-before-*.txt) <(cat snap-after-*.txt)

./reconcile --dry-run        # second pass: expect zero eligible
```
 The only changes should be: order pending to fulfilled, one entitlement, one download token, one delivery attempt, one email. Then run it **again** and confirm nothing changes. If a second run does anything, your job isn't idempotent and you've found a different bug.

### Gotchas that cost time

- **Fingerprint mismatch.** I'd been identifying sessions by the first 12 characters of an **MD5** hash, and the recovery runbook assumed **SHA-256**. A correct session would have failed its own ownership check. Use one fingerprint method everywhere and write it down.
- **Don't start the worker early.** A background worker can chew through queued jobs and change state while you're trying to establish a clean baseline. Start it as part of the approved apply, not before the dry run.
- **Acknowledge unknown sessions with a 2xx** in production. Returning an error just makes Stripe retry something your system will never accept. (Mine does, and I'd leave it that way.)
- **Authorisation gates.** Dry-run first, apply second, by separate approval. A reconcile is a bulk write; treat it like one.

**Status note:** this post describes the reconcile plan (a dry run was approved; the apply was held back). Reword the Fix section as "the plan" and don't claim an outcome unless the owner confirms the apply was run.

## Keeping it healthy

- **Run reconcile on a schedule** (cron or a job queue), not just in emergencies. A pending order older than your threshold and younger than your retention window should be re-checked automatically.
- **Alert on stuck orders:** paid in Stripe, pending locally, older than N minutes. That's your early warning, instead of the customer email.
```sql
-- orders that have been pending long enough to be suspicious
SELECT id, stripe_session_id, created_at
FROM orders
WHERE status = 'pending'
  AND created_at < now() - interval '30 minutes'
  AND created_at > now() - interval '7 days'
ORDER BY created_at;
```
- **Alert on webhook failure counts** and on `ignored` outcomes. A rising `unknown session` count means environments are crossing.
- **One stack per listener.** Before any `stripe listen`, confirm exactly one server holds the forwarding port and that its database is the one you intend. Run one stack at a time. Use separate Stripe accounts or restricted keys per environment where you can.
- **Test the failure on purpose:** pay with forwarding switched off, land on the success page, confirm nothing is fulfilled (the redirect is not proof), then run reconcile and watch it fulfil. Also send the same event twice and confirm the second is a no-op.
- **Re-read this article** when Stripe changes API versions. Pin your version and watch for event-version mismatches on the first transaction after any change.

Takeaway: Stripe knows who paid. Your job is to ask it, carefully, before you start replaying things.

If you'd like a second pair of eyes on your checkout recovery path, nCrypt does that sort of thing. No pressure.
