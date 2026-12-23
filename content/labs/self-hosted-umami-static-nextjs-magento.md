---
title: 'Self-Hosted Umami Across Static HTML, Next.js and Magento'
slug: self-hosted-umami-static-nextjs-magento
description: 'Adding self-hosted Umami to static sites, a Next.js app and a Magento shop: what an audit found, how each was wired, and keeping sign-in tokens out of analytics.'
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

*What this covers: the tracking tags on several of my sites on 23 December 2026. It does not cover installing the Umami server. Anything I did not check is marked as unverified.*

## The starting point

I audited the analytics tags in the live HTML of my public sites. I checked sample pages only, not every page. The result was uneven:

- Several static sites ran Google Analytics 4, Microsoft Clarity and VisitorTracking.
- Umami ran on one section of one site.
- A Cloudflare analytics beacon was on several pages.
- A chat widget was live on only one page that I sampled.
- A Magento shop loaded no tracking tags at all, although its repository had a module for them.
- A Next.js app had no trackers.
- I found no Meta Pixel and no Bing UET tag anywhere.

## The decisions

- Umami, self-hosted, goes on the sites.
- Google Analytics 4 goes, because I am not running Google Ads.
- VisitorTracking stays, as a backup that does not depend on my own infrastructure.

So this is not a "no third parties" setup. Umami is self-hosted, but other tags still run beside it on some sites.

In the examples below, `stats.example.com` stands for the Umami server and `YOUR-WEBSITE-ID` for the ID Umami gives each site.

## Static HTML: one file per site

Tags pasted into every page drift apart. On the static sites with several tags, they moved into one `assets/trackers.js` that the pages load. The Umami part of it looks like this:

```js
function add(src, attrs) {
  var s = document.createElement("script");
  s.async = true;
  s.src = src;
  for (var name in attrs) s.setAttribute(name, attrs[name]);
  document.head.appendChild(s);
}

add("https://stats.example.com/script.js", {
  "data-website-id": "YOUR-WEBSITE-ID",
  "data-domains": "example.com"
});
```

`data-domains` limits tracking to the hostnames you list, so a local copy or a preview host does not add to the numbers.

A single-page site does not need the extra file. One `script` tag is enough.

### A returning-visitor ID, and what it costs

On one site I also give Umami a random ID that is kept in `localStorage`, so that a returning browser can be recognised. It has to be set before the Umami script starts:

```js
try {
  var id = localStorage.getItem("visitor_id");
  if (!id) { id = crypto.randomUUID(); localStorage.setItem("visitor_id", id); }
  window.umamiConfig = { distinctId: id };
} catch (e) { /* storage blocked */ }
```

This is a persistent identifier. It stays until the visitor clears site data. If you use it, say so in your privacy page, and check what consent rules apply to you. Leave it out if you do not need it.

## Next.js: only the public layout

The app has public pages and operator pages. I added Umami to the layout of the public route group only, so operator pages are not tracked:

```tsx
import Script from "next/script";

// inside the public layout's <body>
<Script
  src="https://stats.example.com/script.js"
  data-website-id="YOUR-WEBSITE-ID"
  data-domains="app.example.com"
  data-exclude-search="true"
  data-exclude-hash="true"
  strategy="afterInteractive"
/>
```

## Keeping sign-in tokens out of analytics

The app's sign-in callback receives tokens in the URL. An analytics script that records full URLs would store them.

`data-exclude-search="true"` drops the query string and `data-exclude-hash="true"` drops the fragment before Umami records the URL.

The cost is real. Search terms and UTM campaign parameters are no longer recorded for that app.

Two limits:

- These attributes affect Umami only. Any other script on the same page can still read the full URL.
- I did not inspect the outgoing requests to confirm that no token reaches Umami. **Unverified.**

## Magento: a module and a CSP entry

The shop loads its third-party tags from a small custom module. The module's JavaScript adds the Umami tag:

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

Magento has a Content Security Policy module, so the analytics host also goes into the module's `csp_whitelist.xml`, once for loading the script and once for sending events:

```xml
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
```

Merging this did not turn tracking on. The module had never reached the live server, which is a story of its own. After deploying it, I checked that the live page carried the script tag, that the file was served with the right website ID, and that the CSP listed the host.

## What is not verified

- **Pageview counts.** I have not confirmed in the Umami dashboard that pageviews arrive from these sites.
- **Browsers.** I have no record of the static-site changes being tested in a real browser before merging.
- **Coverage.** The audit sampled pages. There may be tags, or gaps, on pages I did not look at.
