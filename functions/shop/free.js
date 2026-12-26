// Cloudflare Pages Function: POST /shop/free
// Records an opted-in email in R2 and returns the free "Who must be responsible" page.
// shortcut: the address is not verified and there is no rate limit; add double opt-in and Turnstile
// before sending bulk mail or if junk sign-ups appear.
import { page } from './download.js';

const FILE = 'free/who-must-be-responsible.pdf';
export const CONSENT = 'Email me occasional IT tips and product news from nCrypt. I can unsubscribe at any time.';

export async function onRequestPost({ request, env }) {
  const form = await request.formData().catch(() => null);
  const email = String(form?.get('email') || '').trim().toLowerCase();
  // `website` is a hidden field that only bots fill in.
  if (!form || form.get('website') || form.get('consent') !== 'yes' || email.length > 254
    || !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email)) {
    return page(400, 'Check the form', '<p>Enter a valid email address and tick the box, then try again. <a href="/it-ownership-register/#free">Back to the form</a></p>');
  }

  const object = await env.FILES.get(FILE);
  if (!object) return page(500, 'File missing', '<p>The page is unavailable. Email us and we will send it.</p>');
  // The key is the address, so sign-ups are readable in the R2 dashboard and repeats overwrite.
  await env.FILES.put(`optins/${email}.json`, JSON.stringify({ email, consent: CONSENT, at: new Date().toISOString() }));
  return new Response(object.body, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': 'attachment; filename="who-must-be-responsible.pdf"',
      'cache-control': 'no-store',
    },
  });
}
