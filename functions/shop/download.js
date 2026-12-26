// Cloudflare Pages Function: /shop/download?session_id=cs_...
// Stripe Payment Links redirect here. The paid Checkout Session is the proof of purchase.
// Needs: STRIPE_KEY (restricted, read-only) and FILES (R2 bucket binding). See docs/shop.md.

// Payment Link metadata `sku` selects the file. Add one line per product.
const PRODUCTS = {
  'restore-toolkit': { key: 'restore-toolkit/ncrypt-restore-evidence-v1.zip', name: 'Restore Verification Toolkit' },
  'studio-toolkit': { key: 'studio-toolkit/ncrypt-studio-continuity-v1.zip', name: 'Studio Infrastructure Continuity Toolkit' },
  'it-ownership-register': { key: 'it-ownership-register/ncrypt-it-ownership-register-v1.zip', name: 'IT Ownership Register' },
  'starter-leaver': { key: 'starter-leaver/ncrypt-starter-leaver-kit-v1.zip', name: 'Starter and Leaver Kit' },
  'ai-spend': { key: 'ai-spend/ncrypt-ai-spend-workbook-v1.zip', name: 'AI Spend Workbook' },
  homelab: { key: 'homelab/ncrypt-homelab-monitoring-pack-v1.zip', name: 'Homelab Monitoring Pack' },
};

const DAYS_VALID = 30;

export const page = (status, title, body) => new Response(
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title} | nCrypt</title><style>body{font:16px/1.6 system-ui,sans-serif;max-width:36rem;margin:3rem auto;padding:0 1rem}</style></head><body><h1>${title}</h1>${body}<p>Help: <a href="mailto:hello@ncrypt.nz">hello@ncrypt.nz</a> &middot; <a href="/shop/terms/">Terms, refunds and disputes</a></p></body></html>`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } },
);

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const id = url.searchParams.get('session_id') || '';
  const refused = page(403, 'Download not available', '<p>We could not confirm a current paid order for this link. Email us your Stripe receipt and we will sort it out.</p>');
  if (!/^cs_(live|test)_[A-Za-z0-9]+$/.test(id)) return refused;

  const res = await fetch(
    `https://api.stripe.com/v1/checkout/sessions/${id}?expand[]=payment_intent.latest_charge`,
    { headers: { authorization: `Bearer ${env.STRIPE_KEY}` } },
  );
  if (res.status === 404) return refused;
  if (!res.ok) return page(502, 'Try again shortly', '<p>We could not reach the payment provider. Your purchase is safe. Reload this page in a few minutes.</p>');

  const session = await res.json();
  const sku = session.metadata?.sku;
  const product = Object.hasOwn(PRODUCTS, sku) ? PRODUCTS[sku] : null;
  const charge = session.payment_intent?.latest_charge;
  // shortcut: `disputed` stays true after a won dispute; resend the file by hand if that happens.
  if (session.payment_status !== 'paid' || !product || !charge || charge.refunded || charge.disputed
    || Date.now() / 1000 - session.created > DAYS_VALID * 86400) return refused;

  if (!url.searchParams.has('file')) {
    return page(200, 'Thank you', `<p><a href="/shop/download?session_id=${id}&file=1">Download the ${product.name}</a></p><p>Bookmark this page. The link works for ${DAYS_VALID} days. Keep your own copy of the file.</p>`);
  }

  const object = await env.FILES.get(product.key);
  if (!object) return page(500, 'File missing', '<p>Your payment is recorded but the file is unavailable. Email us and we will send it.</p>');
  return new Response(object.body, {
    headers: {
      'content-type': 'application/zip',
      'content-disposition': `attachment; filename="${product.key.split('/').pop()}"`,
      'cache-control': 'no-store',
    },
  });
}
