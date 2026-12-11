---
title: 'Why your sitemap.xml and robots.txt redirect to /login (and how to fix it)'
slug: sitemap-robots-txt-redirect-to-login
description: 'Google can''t index what it can''t fetch. If sitemap.xml and robots.txt return a 302 to /login, your auth gate is eating them. Here''s the check and the fix.'
date: 2026-12-22
author: nCrypt Labs
category: Reliability
tags:
  - SEO
  - Sitemap
  - robots-txt
  - Authentication
  - Web Development
status: draft
---

## Setup

Chatting with someone from a small dev team at a local meetup, I heard a familiar complaint: the app looked great, and search engines seemed to have found exactly one page of it, a login form.

Here's the same trap, caught the day I was about to register a new app with Google Search Console.

## The problem: your login gate is too enthusiastic

Search engines fetch two files before they care about anything else: `/robots.txt` (the rules) and `/sitemap.xml` (the page list). Both must be public, return HTTP 200 and need no cookie.

If your app puts everything behind authentication by default, those two paths get swept up along with the dashboard. The server answers with a 302 to `/login`. The crawler follows it, finds a perfectly valid login page with a 200, and has no idea it just asked for the wrong thing.

Here's what I saw. A quick `curl -i` on the sitemap:

```text
HTTP/2 302
location: /login
set-cookie: session=...; Secure; HttpOnly
cache-control: no-store
```

and on `robots.txt`: the "Redirecting..." stub page. Both. Every request even handed out a fresh session cookie to a robot, which is an odd thing to give a bot.

The server logs told the other half of the story. A third-party SEO crawler had already asked for `robots.txt` weeks earlier: a 302, then a fetch of `/login` (200), then a polite walk through the register and recovery pages. It wasn't being rude. It was being thorough about the only pages it was allowed to see.

The wrong assumption: "Google will find my pages without a sitemap." It can, sometimes, if other sites link to you. But you have no control over what it finds, and a redirect on `robots.txt` is a bad idea. Google's docs say it follows at least five redirect hops and then treats it as a 404. Follow a 302 to a login page and what comes back is HTML, which is not a robots file. Don't make a crawler guess.

## The fix

### 1. Prove it with two commands

```bash
curl -i https://example.com/robots.txt
curl -i https://example.com/sitemap.xml
```

You want `HTTP/2 200`, no `location:` header and no `set-cookie`. Run them from a machine that isn't logged in. A browser where you're signed in will lie to you.

### 2. Add the paths to the public-route list, not the auth gate

Most frameworks have an allow-list for paths that skip authentication (middleware exclusions, `@public` decorators, or a route group). Add these two paths to that list. Don't weaken authentication globally to make them work. In my case the brief was explicit: add them to the existing public-route mechanism and preserve all existing auth behaviour.

Here's the shape of the change in a Next.js-style middleware, where the matcher is the allow-list. The same idea applies to any framework's "skip auth" mechanism:

```ts
// middleware.ts (illustrative)
export const config = {
  // run the auth/locale gate on everything EXCEPT these paths
  matcher: ['/((?!robots\\.txt|sitemap\\.xml|_next/|favicon\\.ico).*)'],
};
```

### 3. Serve the right content

| File | Status | Content type | Contents |
|---|---|---|---|
| `/robots.txt` | 200 | `text/plain` | `User-agent: *`, `Allow: /`, a `Sitemap:` line pointing at the absolute URL, sensible `Disallow` for app paths |
| `/sitemap.xml` | 200 | `application/xml` (or `text/xml`) | Only public, canonical, indexable pages |

```text
# robots.txt
User-agent: *
Allow: /
Disallow: /app/
Disallow: /api/
Sitemap: https://example.com/sitemap.xml
```

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://example.com/</loc></url>
  <url><loc>https://example.com/privacy</loc></url>
</urlset>
```

Keep the sitemap small and honest. Leave out login, registration, recovery, billing, health checks, payment endpoints, and anything inside the app. For a gated product the sitemap is often just the home page plus a couple of public marketing or legal pages. That's fine.

And a reminder that `robots.txt` is a hint, not a lock. It tells polite crawlers where not to go. It protects nothing. Authentication still does that.

### 4. Test it so it can't quietly regress

Write tests that prove:

- unauthenticated `/robots.txt` returns 200, not a redirect;
- unauthenticated `/sitemap.xml` returns 200, not a redirect;
- the sitemap contains the canonical production home page;
- the sitemap contains no authenticated or private routes;
- every genuinely protected route is still protected.

The last one matters most. It's the one that fails when someone "fixes" this by turning the gate off.
```ts
// vitest-style sketch, illustrative
const base = process.env.BASE_URL!;

test.each(['/robots.txt', '/sitemap.xml'])('%s is public', async (path) => {
  const res = await fetch(base + path, { redirect: 'manual' });
  expect(res.status).toBe(200);
  expect(res.headers.get('location')).toBeNull();
});

test('sitemap lists no private routes', async () => {
  const xml = await (await fetch(base + '/sitemap.xml')).text();
  for (const bad of ['/login', '/register', '/app', '/billing']) {
    expect(xml).not.toContain(bad);
  }
});

test('protected routes still redirect when anonymous', async () => {
  const res = await fetch(base + '/app', { redirect: 'manual' });
  expect([301, 302, 303, 307, 401, 403]).toContain(res.status);
});
```

### 5. Then, and only then, tell Google

Add a URL-prefix property for the app's subdomain in Search Console (a domain property on the parent already covers subdomains, but a dedicated property gives you cleaner reporting), submit the sitemap URL, and inspect the home page. (UI labels change, so check them on the day.)

### Gotchas

- **CDN or proxy in front.** A cache can hold the old 302. After deploying, check from outside and purge if needed. (We haven't confirmed this applied in our case.)
- **Redirect-everything-to-HTTPS or locale middleware** can also swallow these paths. Same fix: exclude them.
- **Don't submit before the fix is live.** You'll just get an error in Search Console and a day of confusion.
- **Test with an anonymous session.** Cookies set on the redirect can mask the problem on repeat visits.

## Keeping it healthy

- **After every deploy,** run the two `curl` checks. Put them in your smoke test or CI.
```bash
#!/usr/bin/env bash
# smoke-seo.sh: fail the pipeline if either file stops being public
set -euo pipefail
for p in robots.txt sitemap.xml; do
  code=$(curl -s -o /dev/null -w '%{http_code}' "https://example.com/$p")
  [ "$code" = "200" ] || { echo "FAIL $p -> $code"; exit 1; }
done
echo "robots + sitemap OK"
```
- **When you add a public page,** add it to the sitemap. When you add a private route, check it didn't leak in.
- **Monthly:** open Search Console's page indexing and sitemap reports. A "Couldn't fetch" on the sitemap is your early warning.
- **When you change auth, a framework, or the proxy/CDN:** retest both files first, before anything else.
- **Check the canonical host.** A sitemap listing `http://` or the wrong subdomain will be quietly ignored.
- **Refresh this article** when Google changes its guidance or the Search Console UI. Add a changelog line at the bottom.

Takeaway: a login gate that protects everything, including the files that tell search engines what to index, is doing its job a bit too well.

Related: the other nCrypt Labs posts on keeping small services boring and observable. Happy to look at yours if it's refusing to be indexed.
