---
title: 'Google Ignored My New Page: 3 Days to the First Search Click'
slug: google-not-indexing-new-page-trailing-slash-sitemap
description: 'Google had the site but not the new page. I blamed Cloudflare, robots.txt and Google itself, then found a trailing slash. Here is how to check yours.'
date: 2027-03-30
author: nCrypt Labs
category: Reliability
tags:
  - SEO
  - Google Search Console
  - Cloudflare Pages
  - Sitemaps
  - Structured Data
status: draft
---

GPTBot had found my website. Visitors had apparently dropped in from Japan, France and Singapore, and most of them were probably bots, but I was flattered anyway. Google knew about my home page.

The new page, the one I actually wanted people to see, had been up for about a week. Google's position on it was: *not indexed*.

The whole site was about two pages. It had managed to miss half of it.

## Discovered, and then ignored

If you run a website, [Google Search Console](https://search.google.com/search-console/about) is where you find out what Google thinks of it. Paste an address into the URL Inspection box and it tells you whether that page is in the index, and if not, gives you a reason.

Mine was "Discovered - currently not indexed". In English: we know this page exists, we haven't crawled it yet, and we won't be taking questions.

That status is different from its near twin, and the difference matters:

| Status | What it means |
| --- | --- |
| Discovered - currently not indexed | Google knows the address but hasn't fetched it yet |
| Crawled - currently not indexed | Google fetched the page and chose not to index it |
| Page with redirect | The address sends visitors elsewhere, so it isn't indexed itself |

The first is about getting Google through the door. The second is about what it found inside. I had a door problem, so naturally I started by redecorating.

## Suspect one: Cloudflare

The site is served by Cloudflare Pages, and Cloudflare has a lot of switches for turning bots away. Blocking Google by accident seemed exactly like something I would do.

So I toured the dashboard. Crawlers were set to "do not block". There were no bot rules, no scraper rules, no firewall rules at all. I did find AI Labyrinth, which feeds misbehaving crawlers an endless maze of generated pages. It's bot purgatory, and it's one of the coolest things I have ever been distracted by.

Cloudflare was innocent. I had simply enjoyed the visit.

## Suspect two: robots.txt

Search Console was also showing critical errors around `robots.txt`, the small file that tells crawlers where they may go. I opened it in a browser. It loaded perfectly. Google's report disagreed, then, after a bit of poking, agreed that it could fetch it after all.

A harmless one looks something like this:

```text
User-agent: *
Allow: /

Sitemap: https://www.example.com/sitemap.xml
```

Then I had an idea, which is where the trouble usually starts. My new page lived in its own folder. Did that folder need its *own* `robots.txt`? And its own `llms.txt`?

I asked ChatGPT. It said usually not. I had it generate them anyway.

For the record, it was right. Crawlers only look for `robots.txt` at the root of a host, so a copy in a subfolder is decoration. Google has even published [its robots.txt parser](https://github.com/google/robotstxt), if you'd like to see how the rules are read. As for [llms.txt](https://github.com/AnswerDotAI/llms-txt), it's a proposed convention for helping language models read a site, not a way into Google's index.

## The hour in which nothing worked

By now I was changing things faster than I could remember them. I added a missing meta description. I put in structured data. I moved tags around the page head, read about unique content, and fed JavaScript errors to a chatbot to see what would happen.

I ran the live test, and it said the page was *available* to Google. The index said it was *not on* Google. Both were true: the live test checks whether a page could be indexed right now, while the main result describes what Google has stored from last time.

After about an hour of recording, my official conclusion was "I don't know is the answer", followed by "this has been a fair waste of time". I went away.

## The slash

That evening I came back and tried again. This time Search Console let me ask for the page to be crawled, and then gave me something much more useful than silence: a redirect error.

I checked the address from the command line. You can do the same:

```bash
curl -I https://www.example.com/new-page
```

The answer was something like this:

```http
HTTP/2 301
location: /new-page/
```

There it was. The page didn't live at `/new-page`. It lived at `/new-page/`, with a slash on the end.

This is ordinary behaviour. When a page is an `index.html` inside a folder, Cloudflare Pages serves it at the address with the slash and permanently redirects the version without. A browser follows that so quickly you never notice. I'd been clicking that link all week and never seen it happen.

My sitemap, however, was confidently handing Google the version *without* the slash. I had given a visitor directions to the house next door, then spent the morning asking why they hadn't come in.

## The one-character fix

A sitemap should list the final address of each page, not one that redirects. So mine became, roughly:

```xml
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://www.example.com/</loc>
  </url>
  <url>
    <loc>https://www.example.com/new-page/</loc>
  </url>
</urlset>
```

The canonical tag in the page head should agree with it:

```html
<link rel="canonical" href="https://www.example.com/new-page/">
```

Internal links should use the same form too. The aim is for everything you control to give one answer to the question "where does this page live?"

You can check a whole sitemap at once. This prints the status of every address in it, without changing anything:

```bash
curl -s https://www.example.com/sitemap.xml \
  | grep -o '<loc>[^<]*</loc>' \
  | sed 's/<[^>]*>//g' \
  | while read -r url; do
      printf '%s %s\n' "$(curl -s -o /dev/null -w '%{http_code}' "$url")" "$url"
    done
```

You want a column of `200`. Any `301` or `308` is a page you're sending Google to by the scenic route.

I resubmitted the sitemap, asked for another crawl, and inspected the version with the slash. **Page is indexed.** The version without it still got a no, which was now the correct answer.

## Flying too close to the sun with structured data

A sensible person would have stopped there. But the page had a video on it, Search Console said no video was indexed, and I was on a roll.

Google can read a description of a video from a block of JSON-LD, using the vocabulary from [Schema.org](https://github.com/schemaorg/schemaorg). ChatGPT wrote me one. I pasted it in twice. Then the upload date was missing. Then it had no time zone. Then the whole block broke because of a missing comma. I had vibe coded too close to the sun.

A typical version that keeps everyone happy looks like this:

```html
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "VideoObject",
  "name": "A quick introduction",
  "description": "What the service does, in one short video.",
  "thumbnailUrl": "https://www.example.com/images/intro.jpg",
  "uploadDate": "2025-06-28T10:00:00Z",
  "contentUrl": "https://www.example.com/video/intro.mp4"
}
</script>
```

The `Z` on the end of the date means UTC, and it's what cured the time zone complaint. Google's [Rich Results Test](https://search.google.com/test/rich-results) will find a missing comma far faster than you will.

It's also a better place to experiment than the "Request indexing" button, which has a daily quota. I know this because I used it up.

## The email that looked like bad news

The next night, Google emailed to say there was a new reason some pages weren't being indexed: "Page with redirect". My root address was on the list, and my heart sank.

Then I looked properly. It was the `http://` version, which redirects to `https://`, exactly as it should. That's not a fault. It's Google reporting that it found the old door locked and used the new one.

So before fixing a "Page with redirect" entry, ask whether you *want* that address in search results. If it's an `http://` address or a missing slash, leave it be. If it's an address in your sitemap, fix the sitemap.

## One click

On the third morning I opened Search Console and found a number that wasn't zero.

*Total web search clicks: 1.*

Somebody had searched, seen my page and clicked on it. Probably from New Zealand. Possibly someone I know. I don't care. It was the best single click of my career.

It also opened up the part I'd wanted all along. The Performance report lists the queries people used to find you, which is where guessing about keywords ends and actual SEO begins.

## What I'd do first next time

I can't prove the slash was the whole story. I changed plenty of things that day, and new pages sometimes just need time. But it was the only real fault Google named, and the page was indexed soon after I fixed it. So next time, in this order:

1. Inspect the exact URL in Search Console and read the reason.
2. Run `curl -I` on it and look for a redirect.
3. Make the sitemap, canonical tag and internal links all use the final address.
4. Request indexing once.
5. Go outside.

Step five is the hard one. I recommend it anyway, because the most productive thing I did all day was leave.
