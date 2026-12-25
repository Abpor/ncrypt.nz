---
title: 'Dev log: we bought too many domains, so Claude got the Search Console job'
slug: dev-log-search-console-claude-truenas-permissions
description: 'One day we set up a pile of new domains. The next, Google had to be told about all of them. The story, plus the prompts, checks and scripts for doing it in bulk.'
date: 2027-03-11
author: nCrypt Labs
category: Automation
tags:
  - Dev Log
  - Google Search Console
  - Claude
  - Analytics
  - Python
status: draft
---

According to the transcript of our own recording, the analytics on our new sites were installed by someone called Dr. Jeopardy.

We have no Dr. Jeopardy. What we have is an AI assistant, a phone microphone, and a speech-to-text model with a flair for casting. But we're a little sorry the good doctor isn't real, because the job in front of us called for a specialist with endless patience and no hobbies.

## Yesterday's fun, today's paperwork

The day before, we had set up a bunch of domains, [CreatorOps](https://creatorops.nz/) among them. This is the enjoyable part of a project. Every new domain is pure potential. Nothing is broken, because nothing is there.

Then comes the next morning, when each of those lovely blank slates needs the same chores:

- an analytics property, with its own measurement ID
- the Google tag on every page
- proof to Google that we own the place
- a sitemap, so its pages are easier to find

On one site, that is barely worth a coffee. Across a batch, it's copying, pasting and quietly wondering whether you already did this one. By the third site, your eyes have stopped reading and your hands are running on trust.

So we did the responsible thing and gave it to Claude.

## The mistake that looks exactly like success

Here is what makes this chore sneaky: getting it wrong looks the same as getting it right.

Put site A's measurement ID on site B and nothing complains. The page loads. The tag fires. Visitors are counted, just in the wrong place. You find out weeks later, when one site is mysteriously popular and its sibling appears to be abandoned.

The defence is to write the pairs down once and make everything read from that list. Something like this, saved as `sites.csv`:

```csv
site-one.example,G-AAAAAAAAAA
site-two.example,G-BBBBBBBBBB
site-three.example,G-CCCCCCCCCC
```

The tag itself is short. This is the standard Google version, with a placeholder ID:

```html
<!-- Google tag (gtag.js) -->
<script async src="https://www.googletagmanager.com/gtag/js?id=G-AAAAAAAAAA"></script>
<script>
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
  gtag('config', 'G-AAAAAAAAAA');
</script>
```

It belongs in the shared layout, once, so every page inherits it. Pasting it into individual pages is how you end up with a homepage that is measured beautifully and a contact page nobody has ever officially visited.

## Briefing the doctor

With a tool like [Claude Code](https://github.com/anthropics/claude-code), which works directly on the files in a project, a good brief looks something like this:

```text
Read sites.csv. Each line is a domain and its Google measurement ID.

Start with site-one.example only:
1. Search the project for an existing Google tag or Tag Manager snippet.
   If you find one, stop and tell me.
2. Add the Google tag to the shared layout, using the ID from sites.csv.
3. Build the site and confirm the tag appears once in the output.
4. Show me the diff. Do not deploy.
```

Two lines earn their keep. "Search for an existing tag" matters because two copies of a tag can count one visit twice, which is flattering but not useful. "Start with one" matters because an assistant repeats a mistake just as tirelessly as it repeats a success.

If your visitors are somewhere that requires consent before analytics runs, put that in the brief too. It's much nicer to build in than to bolt on.

## Trust, then curl

An assistant saying "done" is a claim. The live site is the evidence. So before going anywhere near Search Console, it pays to ask every site the same questions. Here is a script for that, `check-sites.sh`:

```bash
#!/usr/bin/env bash
# check-sites.sh: is each live site tagged and ready for Google?
set -uo pipefail

while IFS=, read -r domain ga_id || [[ -n "$domain" ]]; do
  [[ -z "$domain" ]] && continue
  echo "== $domain =="

  if ! html=$(curl -fsSL --max-time 20 "https://$domain/"); then
    echo "  FAIL  home page did not load"
    continue
  fi

  # The right tag, and only one of them
  count=$(grep -oF "gtag/js?id=" <<<"$html" | wc -l)
  if ! grep -qF "gtag/js?id=$ga_id" <<<"$html"; then
    echo "  FAIL  expected tag $ga_id not in the HTML"
  elif (( count > 1 )); then
    echo "  LOOK  tag address appears $count times"
  else
    echo "  ok    tag $ga_id"
  fi

  # Leftover "keep out" signs, in the page or in the headers
  headers=$(curl -fsSIL --max-time 20 "https://$domain/")
  if grep -qiE '<meta[^>]+noindex' <<<"$html" ||
     grep -qiE '^x-robots-tag:.*noindex' <<<"$headers"; then
    echo "  FAIL  home page is set to noindex"
  else
    echo "  ok    no noindex found"
  fi

  # robots.txt and the sitemap
  if curl -fsSL --max-time 20 "https://$domain/robots.txt" | grep -qi '^sitemap:'; then
    echo "  ok    robots.txt lists a sitemap"
  else
    echo "  LOOK  no sitemap line in robots.txt"
  fi

  if curl -fsSL --max-time 20 -o /dev/null "https://$domain/sitemap.xml"; then
    echo "  ok    sitemap.xml loads"
  else
    echo "  LOOK  no sitemap.xml at the usual address"
  fi
done < sites.csv
```

It only reads pages, so the worst it can do is hurt your feelings:

```bash
bash check-sites.sh
```

It has one blind spot. It reads the raw HTML, so a tag that is added later by JavaScript, or through Tag Manager, will show as missing. Check those in a browser, using the realtime report in Google Analytics.

The `noindex` check is there for a classic new-site blunder. You sensibly hide a half-built site from search engines, launch it, and then spend a fortnight wondering why search engines can't see it.

## Convincing Google we own the place

Next is the bit Claude can't bluff through: proving ownership. Search Console offers two kinds of property. A **URL prefix** property covers addresses that start with exactly what you typed. A **domain** property covers the lot, subdomains and all, on both http and https.

For a brand new domain where you control the DNS, the domain property is the tidy choice. Google hands you a text record to add, which looks like this in zone-file form:

```text
site-one.example.  3600  IN  TXT  "google-site-verification=PASTE_YOUR_TOKEN_HERE"
```

Then you press Verify, it fails, and you assume you've broken the internet. Usually you've just been quicker than DNS. Before changing anything, check whether the record is visible yet:

```bash
dig +short TXT site-one.example
```

If the token isn't in the answer, wait. If it is, press the button again. Leave the record there afterwards, because Google rechecks it from time to time.

## Teaching a script to knock on Google's door

Submitting one sitemap by hand is fine. Submitting a batch is how we got into this mess, so here's the scripted version.

Google has a [Search Console API](https://developers.google.com/webmaster-tools), and there is an official [Python client](https://github.com/googleapis/google-api-python-client). You'll need a Google Cloud project with the Search Console API switched on, and a service account with a key file. Then comes the step everyone forgets: add the service account's email address as a user on each property in Search Console. Creating the account doesn't give it access to anything. It just stands outside, holding a key to no doors.

Install the libraries:

```bash
python3 -m venv .venv
.venv/bin/pip install google-api-python-client google-auth
```

This is a typical version of the script, saved as `submit_sitemaps.py`. By default it only looks. It submits when you add `--submit`:

```python
import csv
import sys

from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError

KEY_FILE = "service-account.json"
submit = "--submit" in sys.argv

# Ask for write access only when we intend to write
scope = "https://www.googleapis.com/auth/webmasters"
if not submit:
    scope += ".readonly"

creds = service_account.Credentials.from_service_account_file(
    KEY_FILE, scopes=[scope]
)
service = build("searchconsole", "v1", credentials=creds)

entries = service.sites().list().execute().get("siteEntry", [])
access = {e["siteUrl"]: e["permissionLevel"] for e in entries}

with open("sites.csv", newline="") as f:
    domains = [row[0].strip() for row in csv.reader(f) if row]

for domain in domains:
    prop = f"sc-domain:{domain}"
    sitemap = f"https://{domain}/sitemap.xml"

    if prop not in access:
        print(f"MISSING  {domain}: this account can't see the property")
        continue

    if not submit:
        print(f"FOUND    {domain}: {access[prop]}")
        continue

    try:
        service.sitemaps().submit(siteUrl=prop, feedpath=sitemap).execute()
        print(f"SENT     {domain}: {sitemap}")
    except HttpError as err:
        print(f"ERROR    {domain}: HTTP {err.resp.status}")
```

Look first:

```bash
.venv/bin/python submit_sitemaps.py
```

Then, once the list looks right:

```bash
.venv/bin/python submit_sitemaps.py --submit
```

The `sc-domain:` prefix is how the API refers to a domain property. If you used URL prefix properties, use the full address instead, including the trailing slash.

That key file is a password wearing a JSON costume, so keep it out of Git:

```bash
echo "service-account.json" >> .gitignore
```

And don't paste its contents into a chat, however trustworthy the doctor seems.

## "We're all in here. Wow."

Back to our day. The tags were on, and we were hooking up the rest of the integrations, with the finish line described on camera as "and then they'll all be in Google Search Console. Ready to go."

Next clip: Search Console is open, and there they are. The considered professional response, captured for posterity, was: "We're all in here. Wow."

It's a strange thing to be moved by, a list of our own websites. But yesterday they were names. Now each one was somewhere Google knew about, with the counters running.

A word of caution before you celebrate too hard: being in Search Console is not the same as being in search results. A sitemap is an invitation, and Google decides whether to turn up. New properties also start out empty, so a blank report on the first day is normal and not a personal rejection.

## One more thing, naturally

There's always one job left. Ours was socials. As we said in the clip, "I just need to add socials, which you can do now." We noted it, said "so nice", and moved on.

That "just" is how all of this begins. We just set up a few domains. We just needed analytics. Next time there's a batch, though, the list comes first, the checks come second, and Dr. Jeopardy is on call.
