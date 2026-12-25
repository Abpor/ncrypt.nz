import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestGet } from '../../functions/shop/download.js';

const env = { STRIPE_KEY: 'rk_test_x', FILES: { get: async () => ({ body: 'ZIP' }) } };
const paid = () => ({
  payment_status: 'paid',
  created: Date.now() / 1000,
  metadata: { sku: 'restore-toolkit' },
  payment_intent: { latest_charge: { refunded: false, disputed: false } },
});

async function get(session, query = 'session_id=cs_test_abc&file=1', status = 200) {
  globalThis.fetch = async () => new Response(JSON.stringify(session), { status });
  return onRequestGet({ request: new Request(`https://ncrypt.nz/shop/download?${query}`), env });
}

test('paid order gets the file', async () => {
  const res = await get(paid());
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-disposition'), /ncrypt-restore-evidence-v1\.zip/);
  assert.equal(await res.text(), 'ZIP');
});

test('landing page links to the file', async () => {
  const res = await get(paid(), 'session_id=cs_test_abc');
  assert.match(await res.text(), /session_id=cs_test_abc&file=1/);
});

test('everything else is refused', async () => {
  const bad = {
    unpaid: (s) => { s.payment_status = 'unpaid'; },
    refunded: (s) => { s.payment_intent.latest_charge.refunded = true; },
    disputed: (s) => { s.payment_intent.latest_charge.disputed = true; },
    old: (s) => { s.created -= 31 * 86400; },
    'unknown sku': (s) => { s.metadata.sku = 'toString'; },
    'no charge': (s) => { s.payment_intent = null; },
  };
  for (const [name, change] of Object.entries(bad)) {
    const session = paid();
    change(session);
    assert.equal((await get(session)).status, 403, name);
  }
  assert.equal((await get(paid(), 'session_id=../../v1/charges')).status, 403);
  assert.equal((await get({}, 'session_id=cs_test_abc', 404)).status, 403);
  assert.equal((await get({}, 'session_id=cs_test_abc', 500)).status, 502);
});
