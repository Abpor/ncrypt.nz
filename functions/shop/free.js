// Cloudflare Pages Function: POST /shop/free
// Emails a confirmation link. Nothing joins the list until /shop/confirm is used.
// Needs: FILES (R2), SMTP_USER and SMTP_PASSWORD (an MXroute mailbox). See docs/shop.md.
// shortcut: one email per address per day, no per-visitor limit; add Turnstile if junk requests appear.
import { page } from './download.js';

export const CONSENT = 'Email me occasional IT tips and product news from nCrypt. I can unsubscribe at any time.';
const MAIL_API = 'https://smtpapi.mxroute.com/';
const MAIL_SERVER = 'witcher.mxrouting.net';
const DAY = 86400_000;

const checkInbox = () => page(200, 'Check your email',
  '<p>If that address can receive mail, we have sent it a link. Open it and confirm to get your page. The link works for 7 days. Check your spam folder.</p>');
const unavailable = () => page(503, 'Try again later', '<p>We could not send the email just now. Email us and we will send you the page.</p>');

export async function onRequestPost({ request, env }) {
  const form = await request.formData().catch(() => null);
  const email = String(form?.get('email') || '').trim().toLowerCase();
  // `website` is a hidden field that only bots fill in.
  if (!form || form.get('website') || form.get('consent') !== 'yes' || email.length > 254
    || !/^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email)) {
    return page(400, 'Check the form', '<p>Enter a valid email address and tick the box, then try again. <a href="/it-ownership-register/#free">Back to the form</a></p>');
  }
  if (!env.SMTP_USER || !env.SMTP_PASSWORD) return unavailable();

  // Stops the form being used to flood one inbox. The reply is the same either way.
  const last = await env.FILES.get(`sent/${email}`);
  if (last && Date.now() - Number(await last.text()) < DAY) return checkInbox();

  const token = crypto.randomUUID();
  await env.FILES.put(`pending/${token}.json`, JSON.stringify({ email, consent: CONSENT, at: new Date().toISOString() }));
  const link = `${new URL(request.url).origin}/shop/confirm?token=${token}`;
  const res = await fetch(MAIL_API, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      server: MAIL_SERVER,
      username: env.SMTP_USER,
      password: env.SMTP_PASSWORD,
      from: env.SMTP_USER,
      reply_to: 'hello@ncrypt.nz',
      to: email,
      subject: 'Confirm your email to get the nCrypt page',
      body: `<p>Someone, hopefully you, asked nCrypt for the "Who must be responsible" page with this address.</p>
<p><a href="${link}">Confirm and get the page</a></p>
<p>Confirming also agrees to this: "${CONSENT}"</p>
<p>If this was not you, ignore this email. You will not be added to any list.</p>
<p>NCRYPT LIMITED, NZ company number 8234662. hello@ncrypt.nz</p>`,
    }),
  }).catch(() => null);
  const sent = res?.ok && (await res.json().catch(() => null))?.success === true;
  if (!sent) return unavailable();

  await env.FILES.put(`sent/${email}`, String(Date.now()));
  return checkInbox();
}
