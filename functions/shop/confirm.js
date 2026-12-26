// Cloudflare Pages Function: /shop/confirm?token=...
// GET only shows a button, so mail scanners that open links cannot confirm for someone.
import { page } from './download.js';

const FILE = 'free/who-must-be-responsible.pdf';
const DAYS_VALID = 7;

const expired = () => page(410, 'Link no longer valid',
  '<p>This link has been used or has expired. <a href="/it-ownership-register/#free">Ask for a new one</a>.</p>');

async function lookup(env, token) {
  if (!/^[0-9a-f-]{36}$/.test(token)) return null;
  const object = await env.FILES.get(`pending/${token}.json`);
  const record = object ? JSON.parse(await object.text()) : null;
  return record && Date.now() - Date.parse(record.at) < DAYS_VALID * 86400_000 ? record : null;
}

export async function onRequestGet({ request, env }) {
  const token = new URL(request.url).searchParams.get('token') || '';
  if (!await lookup(env, token)) return expired();
  return page(200, 'Confirm your email',
    `<p>Confirm to get the page and occasional IT tips and product news from nCrypt.</p><form method="post" action="/shop/confirm?token=${token}"><button>Confirm and download</button></form>`);
}

export async function onRequestPost({ request, env }) {
  const token = new URL(request.url).searchParams.get('token') || '';
  const record = await lookup(env, token);
  if (!record) return expired();

  const file = await env.FILES.get(FILE);
  if (!file) return page(500, 'File missing', '<p>The page is unavailable. Email us and we will send it.</p>');
  // The key is the address, so the list is readable in the R2 dashboard and repeats overwrite.
  await env.FILES.put(`optins/${record.email}.json`, JSON.stringify({
    email: record.email, consent: record.consent, requestedAt: record.at, confirmedAt: new Date().toISOString(),
  }));
  await env.FILES.delete(`pending/${token}.json`);
  return new Response(file.body, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': 'attachment; filename="who-must-be-responsible.pdf"',
      'cache-control': 'no-store',
    },
  });
}
