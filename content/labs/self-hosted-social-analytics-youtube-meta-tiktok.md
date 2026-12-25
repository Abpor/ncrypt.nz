---
title: 'Self-Hosting a Social Analytics Stack for YouTube, Meta and TikTok: A Build Log'
slug: self-hosted-social-analytics-youtube-meta-tiktok
description: 'I built my own social analytics with Python, SQLite and systemd, then found two of my brands had identical numbers. The build, the code and the wrong turns.'
date: 2027-02-02
author: nCrypt Labs
category: Automation
tags:
  - Analytics
  - Self Hosting
  - YouTube
  - Meta
  - SQLite
  - OAuth
  - Systemd
  - Homelab
status: draft
---

Two of my brands had exactly the same number of views.

Not similar. Identical, over 28 days, to the last digit. For one lovely second I wondered if I had achieved perfect consistency as a creator. Then I remembered that I have met myself.

One of those channels wasn't being measured at all. My brand new analytics system was reading the *other* channel twice, filing it under two names, and feeling great about it. No error, no warning, just confident nonsense in a tidy table.

This is the story of building that system, and of the small, suspicious check that caught it.

## I automated the posting and forgot the point

I post short videos for several brands across YouTube, Instagram, Facebook, TikTok and LinkedIn. The posting is automated. Knowing whether any of it *worked* was a matter of opening five apps and squinting.

I wanted answers to three questions. Which hook style, playback speed and time slot does best? Which short sends people to which long video? Does the same clip do better on one platform than another?

There are plenty of paid dashboards for this. Naturally, I looked at the sensible option and built my own.

```text
scheduler -> publisher -> short link per post -> platforms
                |                                    |
                v                                    v
        publisher-state.json   <--  nightly collectors (read-only)
                |                    YouTube, Meta, link clicks, CSV drop
                v
          SQLite store  -->  weekly report card  +  read-only dashboard
```

I set some rules first. Everything lands in one [SQLite](https://github.com/sqlite/sqlite) file. Collectors can only read, never post or delete. Credentials live in root-only files outside the repository. A dead token must make a noise. And it's all Python's standard library, because every dependency is a pet you have to feed.

## One table to remember them all

The core is small: what a post *is*, where it went, and how it did each day.

```sql
CREATE TABLE post (
  post_id TEXT PRIMARY KEY,       -- "<edl_id>-<short_id>"
  brand TEXT, hook_style TEXT, speed REAL, publish_at TEXT,
  slot TEXT,                      -- local HH:MM
  campaign_id TEXT, kind TEXT,    -- kind: short | long
  title TEXT, funnel_to TEXT, link_id TEXT, sm_post_id TEXT);

CREATE TABLE post_network (       -- where a post went live
  post_id TEXT, network TEXT, url TEXT, platform_video_id TEXT,
  PRIMARY KEY (post_id, network));

CREATE TABLE metric_daily (
  post_id TEXT, date TEXT, network TEXT NOT NULL DEFAULT '',
  views INTEGER, watch_seconds REAL, avg_view_pct REAL,
  likes INTEGER, shares INTEGER, comments INTEGER, saves INTEGER,
  clicks INTEGER, impressions INTEGER,
  PRIMARY KEY (post_id, date, network));
```

A campaign is one long video plus the shorts cut from it. They already share one edit file, so its ID became the `campaign_id`. The publisher knew the brand, hook, speed and slot too, so I had it write those down when it creates a post. Each source also keeps a raw table, so I can fix a parsing bug and replay the data.

See `network` in that last table? It wasn't in my first version. I had designed a cross-platform comparison with nowhere to put the platform. SQLite can't simply add a column to an existing primary key, so the fix is the old shuffle, something like:

```sql
BEGIN;
ALTER TABLE metric_daily RENAME TO metric_daily_old;
-- create the new metric_daily here, with the network column
INSERT INTO metric_daily (post_id, date, network, views, clicks)
  SELECT post_id, date, '', views, clicks FROM metric_daily_old;
COMMIT;
```

Copy every column you have, not just my two, and keep the old table until the row counts match. Mine has a test that builds an old-shaped database first and then migrates it.

## The link that nearly had a twin

To count clicks, every post needs its own short link. My plan was to host [Shlink](https://github.com/shlinkio/shlink) in a small container: per-visit data, tags, bot flags, the works.

Then I remembered I already had a hosted shortener on my own domain. I had been about to adopt a whole new service to avoid reading one page of API documentation.

[Its API](https://api.linke.to/) is modest. You create a link, you read its total hits, and you get 500 calls a day. There are no tags, no per-visit data and no bot filtering. I tried both calls for real and they worked, with my new link reporting a humbling zero.

A running total means daily clicks are tonight's number minus the last one:

```python
def clicks_since_last(db, post_id, today, total):
    row = db.execute(
        "SELECT total FROM link_total WHERE post_id = ? AND date < ? "
        "ORDER BY date DESC LIMIT 1", (post_id, today)).fetchone()
    db.execute("INSERT OR REPLACE INTO link_total (post_id, date, total) "
               "VALUES (?, ?, ?)", (post_id, today, total))
    return max(0, total - (row[0] if row else 0))
```

That tells me *which* post pulled clicks, not what hour they arrived, and bots get counted as fans. I can live with that.

What I couldn't live with was my first attempt at adding the link, which stuck it on the end of the post. The posting code *already* ended every post with a link. I had nearly launched a campaign of posts that said goodbye twice.

So now the publisher finds the trailing URL and swaps it:

```python
import hashlib, re
from urllib.parse import urlencode, urlsplit, urlunsplit

TRAILING_URL = re.compile(r"https?://\S+(?=\s*$)")

def slug_for(post_id):
    return "p" + hashlib.sha256(post_id.encode()).hexdigest()[:7]

def tagged(url, post_id):
    parts = urlsplit(url)
    extra = urlencode({"utm_campaign": post_id})
    query = f"{parts.query}&{extra}" if parts.query else extra
    return urlunsplit(parts._replace(query=query))

def swap_link(text, post_id, shorten):
    match = TRAILING_URL.search(text)
    if not match:
        raise ValueError("post has no trailing link to replace")
    short = shorten(tagged(match.group(), post_id), slug_for(post_id))
    return text[:match.start()] + short + text[match.end():]
```

If the shortener is down, nothing gets posted and a comment lands on the ticket. That's deliberate, but it does mean a link service can now stop my publishing. Choose your own poison there.

## Signing in to YouTube without a browser

YouTube is the generous one: views, watch time, average percentage viewed, likes and comments, free, with no app review for your own channels.

You make a Google Cloud project, enable the YouTube Analytics API, and create an OAuth client of type **Desktop app**. Then *publish* the app, because refresh tokens for an app left in Testing expire after seven days, and a nightly job that needs me every week isn't automation. It's a relationship.

The Publish button was greyed out until the Branding page had an app name, support email, home page and privacy policy. So I now have a privacy policy protecting me from myself. When Google warns that the app is unverified, **Advanced** lets you continue, which is reasonable when you wrote the app and you are the only user.

My server has no browser, so a little helper prints a sign-in address to open elsewhere. The heart of it looks like this:

```python
import base64, hashlib, secrets
from urllib.parse import parse_qs, urlencode, urlsplit

REDIRECT = "http://localhost:8765/"
SCOPE = "https://www.googleapis.com/auth/yt-analytics.readonly"

def ask_for_code(client_id):
    verifier = secrets.token_urlsafe(64)
    state = secrets.token_urlsafe(16)
    digest = hashlib.sha256(verifier.encode()).digest()
    print("https://accounts.google.com/o/oauth2/v2/auth?" + urlencode({
        "client_id": client_id, "redirect_uri": REDIRECT,
        "response_type": "code", "scope": SCOPE,
        "access_type": "offline", "prompt": "consent", "state": state,
        "code_challenge": base64.urlsafe_b64encode(digest).rstrip(b"=").decode(),
        "code_challenge_method": "S256"}))
    answer = parse_qs(urlsplit(input("Paste the address you landed on: ")).query)
    if answer.get("state") != [state]:
        raise SystemExit("state mismatch, start again")
    return answer["code"][0], verifier
```

You approve, and the browser lands on a `localhost` page that fails to load. This looks like disaster and is in fact success: the code is sitting in the address bar. Paste it back, and the helper exchanges it for a refresh token, saves that in a mode 600 file and makes one real call to prove it works.

## The case of the identical twins

Now, back to those matching numbers.

When I authorised my second brand, its channel never appeared in Google's chooser. The chooser only offers channels for the account you're signed in with, and I was signed in with the wrong one. I clicked through anyway and got a perfectly valid token. For something.

I couldn't ask it *which* channel, because the read-only analytics scope can't read channel names. But I could ask every token for its totals and compare:

```python
import json, urllib.request
from datetime import date, timedelta
from urllib.parse import urlencode

def channel_totals(access_token):
    end = date.today()
    query = urlencode({
        "ids": "channel==MINE", "metrics": "views,estimatedMinutesWatched",
        "startDate": end - timedelta(days=28), "endDate": end})
    request = urllib.request.Request(
        f"https://youtubeanalytics.googleapis.com/v2/reports?{query}",
        headers={"Authorization": f"Bearer {access_token}"})
    with urllib.request.urlopen(request, timeout=30) as response:
        rows = json.load(response).get("rows") or [[]]
    return tuple(rows[0])

def report_twins(tokens):
    seen = {}
    for brand, token in tokens.items():
        totals = channel_totals(token)
        print(brand, totals)
        if any(totals) and totals in seen:
            print(f"WARNING: {brand} and {seen[totals]} look like one channel")
        seen.setdefault(totals, brand)
```

Two brands, one set of numbers. I signed in again with the right account, and they went their separate ways.

If you manage more than one channel, steal this check. A broken token announces itself. A *wrong* token smiles and hands you a chart.

## Meta wanted to see my paperwork

Then came Instagram and Facebook, where I had a valid token, all the right permissions, and access to absolutely nothing. That saga involves system users, several business portfolios and a greyed-out button telling me to come back in some weeks. It earned its own article: [The Meta Token That Could See Nothing](/labs/meta-system-user-token-no-pages-insights/).

The short version: one read-only token now reaches every brand, and I didn't wait weeks.

## TikTok and LinkedIn get a letterbox

TikTok's stats API wants an app registration and a review, and it can say no. LinkedIn's page analytics needs approval as well, and stats for personal posts are mostly not on offer.

So both get a folder. I export a CSV, drop it in, and the nightly job picks it up. It isn't glamorous, but no one has to approve my folder.

I hadn't seen a real export when I wrote the reader, so I had it guess politely and complain usefully:

```python
import csv

ALIASES = {
    "url":   {"video link", "post url", "link", "url"},
    "views": {"video views", "total views", "impressions", "views"},
    "likes": {"total likes", "reactions", "likes"},
}

def read_export(path):
    with open(path, newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        headers = reader.fieldnames or []
        columns = {field: h for field, names in ALIASES.items()
                   for h in headers if h.strip().lower() in names}
        if not {"url", "views"} <= columns.keys():
            raise ValueError(f"{path}: no match for these headers: {headers}")
        return [{f: row[h] for f, h in columns.items()} for row in reader]
```

When it fails, it tells me exactly which headers it *did* find, so the fix is one word in a list. It also speaks up about rows that match no post, and about live posts with no export newer than two weeks. That last one is really a reminder system for me.

## systemd marks my homework

The collector and report run on timers; the dashboard runs all the time. I have used [systemd](https://github.com/systemd/systemd) for years, so I made only three mistakes.

**One:** I wrote a service with no `[Install]` section, and `systemctl enable` gave me a long, disappointed paragraph about it.

**Two:** I put a helpful comment on the end of a line:

```ini
ReadWritePaths=/var/lib/social-stats   # the database lives here
```

systemd doesn't do comments at the end of a line. It read my explanation as a list of folders and complained that each word was not an absolute path. Fair. "Lives" is not a folder.

**Three:** I proudly locked the dashboard to read-only paths. The dashboard also upgrades the database schema when it starts. It lasted until `attempt to write a readonly database`.

Here is roughly where the dashboard's service ended up:

```ini
[Unit]
Description=Social stats dashboard

[Service]
WorkingDirectory=/opt/social-stats
ExecStart=/usr/bin/python3 -m social_stats.dashboard
# Creates /var/lib/social-stats and keeps it writable
StateDirectory=social-stats
ProtectSystem=strict
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

`WorkingDirectory` matters, since `python3 -m` can't find your module from just anywhere. `StateDirectory` fixes another of my first-run embarrassments, a database folder that didn't exist.

The nightly job is a `Type=oneshot` service with a timer beside it:

```ini
[Unit]
Description=Collect social stats every night

[Timer]
OnCalendar=*-*-* 02:30:00
Persistent=true

[Install]
WantedBy=timers.target
```

Turn it on, run it once by hand, and read what it says:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now social-stats-collect.timer
sudo systemctl start social-stats-collect.service
journalctl -u social-stats-collect.service -n 50 --no-pager
```

Mine used to fail with exit code 1 and total silence. Correct, and about as useful as a smoke alarm that only blinks. It now prints every problem it found.

## A dashboard that knows when to shut up

The dashboard is a few hundred lines of Python producing plain HTML and SVG bars, with no JavaScript. It shows campaigns, each long video against its clips, platforms side by side, and a health page. Pages read through a connection that can't write:

```python
import sqlite3

db = sqlite3.connect("file:/var/lib/social-stats/stats.db?mode=ro", uri=True)
```

It has no login, so it listens on localhost only. The plan is to put it behind [cloudflared](https://github.com/cloudflare/cloudflared) and Cloudflare Access, never an open port.

My favourite feature is in the weekly report, which posts a card with the best and worst posts and compares hooks, speeds and slots. Or it declines to:

```python
def compare(groups, min_posts=3):
    """groups: {"question": [views, views, ...], "fail": [...]}"""
    ready = {k: v for k, v in groups.items() if len(v) >= min_posts}
    if len(ready) < 2:
        counts = ", ".join(f"{k}: {len(v)}" for k, v in groups.items())
        return f"too few posts to tell ({counts})"
    ranked = sorted(ready, key=lambda k: sum(ready[k]) / len(ready[k]), reverse=True)
    return " > ".join(ranked)
```

With a few posts a day, most comparisons will be noise for weeks. Any dashboard will happily rank two videos and call it a strategy. Mine says "too few posts to tell", which is the most honest thing any analytics tool has ever said to me.

## The bit where I admit it's Tuesday, not launch day

At the time of writing, the plumbing is tested and the water isn't on. The sign-ins work, the short links work, the dashboard serves its pages and refuses writes, and 57 unit tests pass against made-up data. But no real post has travelled the whole route yet.

The biggest unknown is whether my scheduler hands back each post's public address. YouTube and Meta matching both depend on it, and if it doesn't, I'll be adding video IDs by hand. The per-video numbers, the click counts and the CSV headers all still have to meet reality.

There's one limit I already know about. A post goes to several networks with a single short link, so I can't tell which network a click came from. That would take a link per network.

Still, I learned the main lesson before the first real number arrived. Getting data was never the hard part. The hard part is building something suspicious enough to notice when the data is lying, and polite enough to tell you.

So before you trust a dashboard, ask it a question you already know the answer to. Mine told me I was twins.
