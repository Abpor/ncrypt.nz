---
title: 'Self-Hosted Umami Across Static HTML, Next.js and Magento'
slug: self-hosted-umami-static-nextjs-magento
description: 'I went to add self-hosted Umami to static sites, a Next.js app and a Magento shop. First I had to find out what was already tracking, and what should never be.'
date: 2027-01-12
author: nCrypt Labs
category: Automation
tags:
  - Umami
  - Analytics
  - NextJS
  - Magento
  - Privacy
  - Self Hosting
status: draft
---

An analytics script has a simple job: whenever somebody opens a page, it writes down the address.

The sign-in callback of my Next.js app also has a simple job. It receives tokens, and they arrive in the address.

I was about to introduce these two to each other.

This was meant to be the easy bit. I had [Umami](https://github.com/umami-software/umami), an open source analytics tool, running on my own server. All that remained was to add one script tag to a handful of sites. One tag! I've spent longer choosing a font.

But the sites were built three different ways, and each one had its own idea of what "add one tag" means.

## First, find out who's already at the party

Before adding a tracker, I wanted to know which ones I had. You'd think I would know that. They're my sites.

Reading the repositories wasn't enough, because some tags never appear there. Cloudflare, for example, can add its analytics beacon to a page on the way past. So I checked the HTML that visitors were really getting. A tidy version of that audit looks something like this:

```bash
#!/usr/bin/env bash
# usage: ./audit.sh < urls.txt
declare -A tags=(
  [Umami]='data-website-id'
  [GA4]='googletagmanager\.com/gtag/js'
  [Clarity]='clarity\.ms/tag'
  [Cloudflare]='static\.cloudflareinsights\.com'
  [VisitorTracking]='visitortracking'
  [MetaPixel]='connect\.facebook\.net'
  [BingUET]='bat\.bing\.com'
)

while IFS= read -r url; do
  echo "== $url"
  if ! html=$(curl -fsSL --max-time 20 "$url"); then
    echo '   could not fetch'
    continue
  fi
  for name in "${!tags[@]}"; do
    if grep -qiE "${tags[$name]}" <<<"$html"; then echo "   $name"; fi
  done
done
```

I sampled pages rather than checking every one, and even the sample was humbling:

| Where | What was there |
| --- | --- |
| Several static sites | Google Analytics 4, Microsoft Clarity and VisitorTracking |
| One section of one site | Umami, all alone |
| Several pages | A Cloudflare beacon |
| One sampled page | A chat widget, waiting for someone to talk to |
| The Next.js app | Nothing |
| The Magento shop | Nothing, despite having a module for exactly this |

Some of my sites had three trackers and others had none. This was less a strategy than a sediment.

## Deciding who gets to stay

Umami goes everywhere. Google Analytics 4 goes away, because I'm not running Google Ads and had no good reason to keep it.

VisitorTracking stays, for a slightly embarrassing reason: Umami lives on my infrastructure. If my server falls over, so does the thing counting how many people noticed. I wanted a backup that doesn't share my electricity.

So this isn't a heroic tale of banishing every third party. It's a tale of knowing which ones are there, which was already an improvement.

## Static HTML: the copy-paste years catch up with me

For a plain HTML site, Umami is one line in the `head`. Here and below, `stats.example.com` stands for the Umami server, and `YOUR-WEBSITE-ID` for the ID it gives each site:

```html
<script defer src="https://stats.example.com/script.js"
        data-website-id="YOUR-WEBSITE-ID"
        data-domains="example.com,www.example.com"></script>
```

`data-domains` is the quiet hero. Umami only counts visits on the hostnames you list, so a preview copy, or me refreshing localhost forty times, stays out of the numbers. List the `www` version separately if you use it.

For a one-page site, that's the whole job. On a bigger site, pasting tags into every page is how I got my sediment in the first place. You update nine pages, forget the tenth, and find it two years later.

So the sites with several tags got a single file, `assets/trackers.js`:

```js
(function () {
  function add(src, attrs) {
    var s = document.createElement("script");
    s.async = true;
    s.src = src;
    for (var name in attrs) s.setAttribute(name, attrs[name]);
    document.head.appendChild(s);
  }

  add("https://stats.example.com/script.js", {
    "data-website-id": "YOUR-WEBSITE-ID",
    "data-domains": "example.com,www.example.com"
  });

  // Any other tag you decide to keep goes here, once.
})();
```

Every page then loads that one file:

```html
<script src="/assets/trackers.js" defer></script>
```

Next time I change my mind, I change it in one place. To find the page I forgot, because there's always one, this lists every HTML file that doesn't mention it:

```bash
grep -RL --include='*.html' 'assets/trackers.js' .
```

There's a lovely catch. My audit script looks for tags in the HTML, and I'd just moved them out of the HTML. The tidier I made my sites, the less my own audit could see. It now needs one more entry in its list:

```bash
[TrackersFile]='assets/trackers\.js'
```

## "Haven't we met?"

On one site, I also wanted to recognise a returning browser. That takes a random ID, kept in the browser's `localStorage` and handed to Umami.

The order matters. By default, Umami records the page view as soon as it loads, before you've had a chance to say who's visiting. One way to arrange it is to switch off automatic tracking, then do the introductions yourself:

```js
var s = document.createElement("script");
s.src = "https://stats.example.com/script.js";
s.setAttribute("data-website-id", "YOUR-WEBSITE-ID");
s.setAttribute("data-domains", "example.com,www.example.com");
s.setAttribute("data-auto-track", "false");

s.onload = function () {
  try {
    var id = localStorage.getItem("visitor_id");
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("visitor_id", id);
    }
    umami.identify(id);
  } catch (e) { /* storage blocked: carry on without an ID */ }
  umami.track();
};

document.head.appendChild(s);
```

This replaces the ordinary Umami tag on that site. Use both and you'll count everyone twice, which is flattering but wrong.

It also changes the deal with your visitors. A random ID is still a persistent identifier, and it stays until they clear their site data. Say so on your privacy page, check which consent rules apply to you, and skip it if you don't need it. "It might be interesting" is how sediment starts.

## Next.js: the staff entrance doesn't need a counter

The Next.js app has public pages and operator pages. I'm the operator. I don't need a chart showing that I visited my own admin screen.

[Next.js](https://github.com/vercel/next.js) makes this pleasant with route groups: folders in brackets that organise the code without changing the URLs. A typical shape is:

```text
app/
  (public)/
    layout.tsx        <- Umami goes here
    page.tsx
    auth/callback/page.tsx
  (operator)/
    layout.tsx        <- and not here
    admin/page.tsx
```

The trap is assuming that "not in that layout" always means "not tracked". Umami also watches for navigation inside the app. If both groups share one root layout, someone who starts on a public page and clicks through to an operator page never reloads, so the script comes along for the ride.

Giving each group its own root layout, with its own `html` and `body`, avoids that. Next.js does a full page load when you cross between them, and Umami is left at the door.

## Back to those tokens

That leaves the callback page, which is public, and therefore about to be tracked, with a sign-in token in its URL.

Self-hosting doesn't make that fine. A token in my own analytics database is still a token somewhere it has no business being, along with every backup of that database.

Umami has two attributes for this. One drops the query string, everything after the `?`. The other drops the fragment, everything after the `#`. Sign-in flows can use either, so I used both:

```tsx
// app/(public)/layout.tsx
import Script from "next/script";
import type { ReactNode } from "react";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <Script
          src="https://stats.example.com/script.js"
          data-website-id="YOUR-WEBSITE-ID"
          data-domains="app.example.com"
          data-exclude-search="true"
          data-exclude-hash="true"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
```

The effect is roughly this, which you can paste into a browser console:

```js
const url = new URL("https://app.example.com/auth/callback?code=FAKE#access_token=FAKE");
url.search = "";
url.hash = "";
console.log(url.href); // https://app.example.com/auth/callback
```

It isn't free. Search terms and UTM campaign tags live in the query string too, so for this app they're gone. I'd rather lose a campaign report than collect credentials as a hobby.

And it only restrains Umami. Any other script on that page can still read the whole address, which is an excellent reason not to invite any.

To check your own, open the callback page with a made-up token, as above. In the browser's Network tab, filter for `api/send`, and read what was sent. The word `FAKE` shouldn't be in it. That's still on my own list, so take the attributes as the design and the Network tab as the proof.

## Magento would like to see some identification

Then there was the shop. [Magento](https://github.com/magento/magento2) doesn't do "just paste it in the head". My shop loads its tags from a small custom module, so the module's JavaScript gained a section for Umami:

```js
if (!document.getElementById('site-umami')) {
    var umamiScript = document.createElement('script');

    umamiScript.id = 'site-umami';
    umamiScript.src = 'https://stats.example.com/script.js';
    umamiScript.defer = true;
    umamiScript.setAttribute('data-website-id', 'YOUR-WEBSITE-ID');
    umamiScript.setAttribute('data-domains', 'shop.example.com');

    document.head.appendChild(umamiScript);
}
```

The `id` check stops the tag being added twice if the file runs twice.

Magento also has a Content Security Policy, which is a guest list of the hosts a page may talk to. Umami needs to be on it twice: once to load the script, and once to send the visit back. That's the module's `etc/csp_whitelist.xml`:

```xml
<?xml version="1.0"?>
<csp_whitelist xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
               xsi:noNamespaceSchemaLocation="urn:magento:module:Magento_Csp:etc/csp_whitelist.xsd">
    <policies>
        <policy id="script-src">
            <values>
                <value id="umami-script" type="host">https://stats.example.com</value>
            </values>
        </policy>
        <policy id="connect-src">
            <values>
                <value id="umami-connect" type="host">https://stats.example.com</value>
            </values>
        </policy>
    </policies>
</csp_whitelist>
```

The second entry is the easy one to miss. Where the policy is enforced, forgetting it gives you a script that loads perfectly and then can't tell anyone what it saw.

I merged it, leaned back, and absolutely nothing happened.

Remember the audit, where the shop had a tracking module but no tracking? It turned out that the module had never reached the live server. I'd been carefully improving a file that existed only in git. That deserved its own article, and it got one: "Merged Is Not Deployed".

## Trust nobody, especially the person who merged it

Once the module was deployed, I asked the shop rather than the repository. The checks amount to this:

```bash
SHOP=https://shop.example.com

# 1. Is our script on the page?
js=$(curl -fsSL "$SHOP/" | grep -oE 'https://[^"]+/js/trackers(\.min)?\.js' | head -n 1)
echo "script: ${js:-NOT FOUND}"

# 2. Does the file contain the right website ID?
[[ -n $js ]] && curl -fsS "$js" | grep -o 'YOUR-WEBSITE-ID' | head -n 1

# 3. Is the analytics host on the guest list?
curl -sS -o /dev/null -D - "$SHOP/" \
  | grep -i '^content-security-policy' | grep -o 'stats\.example\.com'
```

The tag was there, the ID was right, and the policy listed the host. The last step is to visit each site and watch yourself turn up in the Umami dashboard. I hadn't ticked that off when I wrote this, so I'm claiming that the tags are in place, not that the numbers are in.

After you've watched yourself arrive, you can ask Umami to ignore you. Run this in the console, once per site and browser:

```js
localStorage.setItem("umami.disabled", "1");
```

## One tag, as promised

In the end, it really was one tag. It just had to be wrapped in a shared file for the static sites, fenced into a layout for Next.js, and given written permission for Magento.

The tag was never the work. The work was finding out what my sites were already doing, and deciding what this one shouldn't be allowed to see. An analytics tool will happily record anything you put in front of it. It's worth taking a look at the address bar first.
