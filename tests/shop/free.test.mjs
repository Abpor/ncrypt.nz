import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../../functions/shop/free.js';

async function post(fields) {
  const saved = new Map();
  const env = { FILES: { get: async () => ({ body: 'PDF' }), put: async (key, value) => saved.set(key, value) } };
  const request = new Request('https://ncrypt.nz/shop/free', { method: 'POST', body: new URLSearchParams(fields) });
  return { res: await onRequestPost({ request, env }), saved };
}

test('opted-in email is recorded and gets the page', async () => {
  const { res, saved } = await post({ email: ' A.B@Example.co.nz ', consent: 'yes' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'application/pdf');
  assert.equal(await res.text(), 'PDF');
  assert.deepEqual([...saved.keys()], ['optins/a.b@example.co.nz.json']);
  assert.match(saved.values().next().value, /unsubscribe/);
});

test('nothing is recorded without consent, a real address, or from a bot', async () => {
  for (const fields of [
    { email: 'a@b.co' },
    { email: 'not-an-email', consent: 'yes' },
    { email: '../x@b.co/y', consent: 'yes' },
    { email: 'a@b.co', consent: 'yes', website: 'spam' },
  ]) {
    const { res, saved } = await post(fields);
    assert.equal(res.status, 400, JSON.stringify(fields));
    assert.equal(saved.size, 0);
  }
});
