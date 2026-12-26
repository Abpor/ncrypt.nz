import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../../functions/shop/free.js';
import { onRequestGet as confirmGet, onRequestPost as confirmPost } from '../../functions/shop/confirm.js';

const object = (value) => ({ body: value, text: async () => value });

function setup({ mailOk = true } = {}) {
  const saved = new Map([['free/who-must-be-responsible.pdf', 'PDF']]);
  const mail = [];
  const env = {
    SMTP_USER: 'news@ncrypt.nz',
    SMTP_PASSWORD: 'x',
    FILES: {
      get: async (key) => (saved.has(key) ? object(saved.get(key)) : null),
      put: async (key, value) => { saved.set(key, value); },
      delete: async (key) => { saved.delete(key); },
    },
  };
  globalThis.fetch = async (url, init) => {
    mail.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ success: mailOk }));
  };
  const post = (fields) => onRequestPost({ env, request: new Request('https://ncrypt.nz/shop/free', { method: 'POST', body: new URLSearchParams(fields) }) });
  const keys = (prefix) => [...saved.keys()].filter((key) => key.startsWith(prefix));
  return { env, saved, mail, post, keys };
}

const good = { email: ' A.B@Example.co.nz ', consent: 'yes' };
const linkIn = (mail) => mail.body.match(/href="([^"]+)"/)[1];
const at = (env, url, handler) => handler({ env, request: new Request(url) });

test('nobody joins the list until they press confirm', async () => {
  const { env, mail, post, keys } = setup();
  assert.equal((await post(good)).status, 200);
  assert.equal(mail[0].to, 'a.b@example.co.nz');
  assert.deepEqual(keys('optins/'), []);

  const link = linkIn(mail[0]);
  assert.match(await (await at(env, link, confirmGet)).text(), /<form method="post"/);
  assert.deepEqual(keys('optins/'), [], 'opening the link must not confirm');

  const res = await at(env, link, confirmPost);
  assert.equal(res.headers.get('content-type'), 'application/pdf');
  assert.deepEqual(keys('optins/'), ['optins/a.b@example.co.nz.json']);
  assert.equal((await at(env, link, confirmPost)).status, 410, 'link works once');
});

test('one email per address per day', async () => {
  const { mail, post } = setup();
  await post(good);
  assert.equal((await post(good)).status, 200);
  assert.equal(mail.length, 1);
});

test('expired and made-up links are refused', async () => {
  const { env, saved, mail, post, keys } = setup();
  await post(good);
  const [key] = keys('pending/');
  saved.set(key, JSON.stringify({ ...JSON.parse(saved.get(key)), at: new Date(Date.now() - 8 * 86400_000).toISOString() }));
  assert.equal((await at(env, linkIn(mail[0]), confirmPost)).status, 410);
  assert.equal((await at(env, 'https://ncrypt.nz/shop/confirm?token=../optins/x', confirmGet)).status, 410);
  assert.deepEqual(keys('optins/'), []);
});

test('mail failure or missing password says so and does not throttle', async () => {
  const failing = setup({ mailOk: false });
  assert.equal((await failing.post(good)).status, 503);
  assert.deepEqual(failing.keys('sent/'), []);
  const unset = setup();
  delete unset.env.SMTP_PASSWORD;
  assert.equal((await unset.post(good)).status, 503);
  assert.equal(unset.mail.length + unset.keys('pending/').length, 0);
});

test('nothing happens without consent, a real address, or from a bot', async () => {
  const { mail, post, keys } = setup();
  for (const fields of [
    { email: 'a@b.co' },
    { email: 'not-an-email', consent: 'yes' },
    { email: '../x@b.co/y', consent: 'yes' },
    { email: 'a@b.co', consent: 'yes', website: 'spam' },
  ]) assert.equal((await post(fields)).status, 400, JSON.stringify(fields));
  assert.equal(mail.length + keys('pending/').length, 0);
});
