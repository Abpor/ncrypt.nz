---
title: 'Self-Hosting a Social Analytics Stack for YouTube, Meta and TikTok: A Build Log'
slug: self-hosted-social-analytics-youtube-meta-tiktok
description: 'A small self-hosted analytics pipeline: SQLite, YouTube and Meta collectors, short-link clicks, a TikTok CSV drop and a read-only dashboard. What worked, and what is unproven.'
date: 2026-12-21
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

*A build log, not a finished product. Everything marked "observed" I saw happen. Everything marked "documented" or "unverified" I read or assumed and have not yet watched work. All names, IDs and domains below are placeholders.*

I post short videos to several brands across YouTube, Instagram, Facebook, TikTok and LinkedIn through a scheduling tool. Posting was automated. Knowing what worked was not. I wanted one place that answers: which hook style, speed and time slot performs best, which short pulls people to which long video, and does a clip do better on one platform than another.

I did not want another SaaS dashboard, so I built a small collector pipeline on a box I already run. This is the order I did it in, including the parts that went wrong.

## What it does

```text
scheduler -> publisher -> short link per post -> platforms
                |                                    |
                v                                    v
        publisher-state.json   <--  nightly collectors (read-only)
                |                    YouTube, Meta, link clicks, CSV drop
                v
          SQLite store  -->  weekly report card  +  read-only dashboard
```

The rules I set before writing code:

- **One store.** Every metric lands in one SQLite file, keyed so a post, its short link and its platform video join cleanly.
- **Read-only.** Collectors only read. Nothing in the analytics side can publish, edit or delete.
- **Fail loudly.** A dead token must raise a visible alert, never return an empty result.
- **Refuse to rank noise.** A handful of posts a day means most comparisons are meaningless for weeks. The report says "too few posts to tell" instead of ranking.
- **Credentials live in root-only files outside the repository.** Never printed, never committed.

Python standard library only. No new dependencies.

## Step 1: the store

Two shared tables, plus one raw table per source so a parsing bug can be re-run:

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

The `network` column was not in my first sketch. I added it when I decided I wanted cross-platform comparisons, which meant migrating a database that already existed. The migration renames the old table, creates the new one and copies the rows over. It is covered by a test that builds an old-shaped database first.

A campaign, in my pipeline, is one edit: a long video plus the short clips cut from it. That falls out naturally because they share one edit-decision file, so `campaign_id` is just that file's ID.

## Step 2: give every post an identity and a short link

The publisher already knew each post's brand, hook style, speed and slot. I made it write those, plus the campaign and clip kind, into its state file when it creates a post. A sync step copies them into the `post` table.

For click counts I planned to self-host [Shlink](https://shlink.io) in a small LXC, with per-visit data, tags and bot flags. Then I remembered I already had a hosted shortener on my own domain, and that I did not want a new service to patch. So I checked its API instead (documented, from its public docs):

- create: one call with the long URL, a custom slug, a title and a domain;
- read: one call returns the link's `total_hits`;
- no tags, no per-visit data, no bot filtering, and a limit of 500 calls a day.

I tested create and read against the real service. **Observed:** both worked as written, and a new link reported zero hits.

The trade-off is real. With only a running total, daily clicks have to be the difference between tonight's total and last night's, dated by the day I collected them, and bots are counted. Per-day timing and bot filtering are not possible. For "which post pulled more clicks" that is enough. For "when did the spike happen" it is not.

Two design details that mattered:

1. **The slug is a hash of the post key** (`p` plus seven hex characters), because the key itself is long. The full key goes in the link's title and in a `utm_campaign` parameter on the destination.
2. **The link replaces the URL already in the post text; it does not add a second one.** My first version appended a short link, and then I found the posting code already ends every post with a call-to-action and a link (the long video, a clip link, or the brand home page). Appending would have shown two links. Now the publisher finds the trailing URL, shortens that, and swaps it in. If the shortener is down, the publish stops with a comment on the ticket and creates no post. That is loud on purpose, and it means a shortener outage blocks posting, which you may not want.

## Step 3: YouTube, on a headless box

This was the first collector and the one with the cleanest data: views, watch time, average view percentage, likes and comments per video, free, and no app review for your own channels.

**Google Cloud setup (documented):**

1. Create a project and enable the **YouTube Analytics API**.
2. Create an OAuth client of type **Desktop app**.
3. On the consent screen, add yourself as a test user, then **publish** the app. In Testing mode refresh tokens expire after seven days (unverified), and a weekly re-login defeats a nightly job.
4. Publishing is greyed out until the Branding page has an app name, support email, home page URL and privacy policy URL. A short private-use privacy page on your own site satisfies it.
5. When Google warns that the app is unverified, click **Advanced** and continue. That is normal for an app only you use.

The box has no browser, so I wrote a small helper. It prints a Google sign-in URL (with PKCE and a state check), you open it anywhere, allow read-only access, and the browser lands on a `localhost` page that fails to load. You copy that address and paste it back. The helper exchanges the code, stores the refresh token in a mode 600 file and makes one analytics call to prove it works. I chose this over Google's device flow because I believe that flow does not allow the analytics scope (unverified).

Only `yt-analytics.readonly` is requested.

### The check that caught a wrong token

The sign-in screen lists channels only for the Google account you use. When I authorised my second brand, it never appeared in the chooser, and I could not tell whether the token belonged to the right channel, because the read-only scope cannot read channel names.

So I added a check that prints each brand's channel-level views over 28 days. **Observed:** two brands returned identical numbers. One token was silently the other brand's channel. I signed in again as the correct account and the numbers diverged. If you manage several channels, build this check. Without it you get plausible data attributed to the wrong brand.

## Step 4: Meta (Instagram and Facebook)

This was the slowest to unblock, mostly because of Business Manager. The code is the easy half. I expected app review to be the obstacle; for my own assets it was not, but the permissions model was.

**App.** Use an existing developer app or create a Business-type app. Meta's newer flow asks for "use cases" rather than products; if you can choose "Other" you get the classic product list. I set up **Instagram** using the **API setup with Facebook login**. Meta labels it legacy and recommends the unified login, which issues Instagram-user tokens on a different host. I stayed on the Facebook-login route because it works with a Business Manager system-user token, which does not expire. If Meta retires it, only the Graph calls change.

**System user.** In Business settings, add the app to the portfolio, create a system user with the Employee role, and give that user a role on the app. Without the app role, the token screen says "No permissions available". Then assign assets.

**Assets, read-only.** For each Page and Instagram account, choose partial access and tick **Insights** only. Not Content, Messages or Ads. Content lets the system user create and delete posts. The token's scopes are read-only, but there is no reason to hold the extra power. **Observed:** Insights alone was enough for the Page and Instagram lookups.

**Token scopes:** `instagram_basic`, `instagram_manage_insights`, `pages_read_engagement`, `read_insights`. Despite the name, `instagram_manage_insights` is read-only.

### Debugging an empty token

My first check returned HTTP 400 for every call, with no explanation. Graph does say why, in the error body, so I made the check print the error code and message (never the token). It showed code 10, a missing-permission message, and for Instagram "object does not exist or cannot be loaded due to missing permissions".

The token was valid and held all four scopes. The problem was that it could reach **no Pages at all**. I added a second diagnostic that calls `/me/permissions` and `/me/accounts` and prints what the token can see. It was empty, because the system user had no assets assigned. After assigning Insights on the Pages and Instagram accounts, the same check listed both and resolved the right names.

### Several portfolios

My brands were spread across several Business portfolios, and a system user sees only the assets of its own portfolio. The fix was partner sharing: in each other portfolio, add the main portfolio as a partner and share the Page and Instagram account with Insights only. Then assign them to the system user in the main portfolio. One token now reaches every brand.

I first tried the other direction, adding the other portfolio as a partner of the main one. That button was greyed out with a message saying I would have to wait some weeks. This is a Meta restriction on newer portfolios. Sharing from the other side was not restricted, and worked immediately (observed). I would not wait out a "weeks" message. Try the other side first.

Placeholders for the shape of the credentials file:

```json
{"brands": {
  "orbit":  {"token": "SYSTEM_USER_TOKEN", "ig_user_id": "17841400000000001", "fb_page_id": "444444444444444"},
  "pulse":  {"token": "SYSTEM_USER_TOKEN", "ig_user_id": "17841400000000002", "fb_page_id": "555555555555555"}
}}
```

**Unverified:** the per-post insight calls. Graph returns lifetime totals, not daily, so the collector stores each night's total and writes the difference. Metric names differ by media type, so if a combined request is rejected it falls back to asking for one metric at a time and keeps whatever works. None of that has run against a live post yet.

## Step 5: TikTok and LinkedIn by CSV

TikTok's video-stats API needs app registration and review, and may refuse. LinkedIn page analytics needs approval for its community API, and personal-profile post stats are largely not available at all. I did not want to wait weeks for either.

So both are a drop folder. Export the CSV from TikTok Studio, or Save As CSV from LinkedIn's spreadsheet export, drop it in a folder, and the nightly job reads it. Rows are matched to posts by video ID or URL. Totals are again lifetime, so daily numbers are differences between exports, dated by the file's modified date.

I do not know the real column names. The collector has a list of likely headers and, if a file matches none, raises an alert that lists the headers it found, so I can fix the aliases against a real export instead of guessing now. It also alerts on rows that match no post, and on posts that are live with no export newer than two weeks. **Unverified** until I have a real file.

## Step 6: the report and the dashboard

The weekly job posts one card to the approval board: top and bottom posts per brand, and comparisons by hook style, speed and slot. A comparison is only ranked when at least two groups each have three or more posts. Otherwise it prints the counts and says "too few posts to tell".

The dashboard is a few hundred lines of standard-library Python: server-rendered HTML, inline SVG bars, no JavaScript. Pages are campaigns, one campaign (the long video against each clip), a platform comparison and a health page. It opens the database read-only, serves GET only and escapes every value from the database. It has **no login**, so it listens on localhost and the plan is a Cloudflare Tunnel behind Access, never an open port.

## Step 7: systemd, and three mistakes

Nightly collect and weekly report are `Type=oneshot` services on timers. The dashboard is a long-running service. I made three mistakes worth passing on:

1. **A unit with no `[Install]` section.** `systemctl enable` refuses it with a long message about "no installation config". Add `WantedBy=multi-user.target`.
2. **An inline comment on a directive line.** systemd has no inline comments, so `ReadWritePaths=/var/lib/x   # why` made it read each comment word as a path and log "path is not absolute". Put comments on their own line.
3. **`ReadOnlyPaths` on a service that upgrades its database on start.** The dashboard exits on `attempt to write a readonly database` when the schema needs migrating. The page queries use a read-only connection regardless, so the fix was to let the unit write to the directory and keep the query connection read-only.

Smaller ones: the database directory did not exist on first run, and `systemctl` units that run `python3 -m` must set `WorkingDirectory` to the project, because the module is not importable from anywhere else. A silent exit-1 from a failed collect is correct behaviour, but unhelpful, so it now also prints each problem.

## What is verified, and what is not

**Observed working:**

- creating a short link and reading its total through the shortener API;
- the OAuth helper for several channels, and the duplicate-channel check;
- Meta accounts resolving to the right names for every brand, through one token, once assets were assigned;
- the dashboard serving every page, rejecting writes and escaping stored text;
- 57 new unit tests against fixtures.

**Not yet proven, because no post has gone through it yet:**

- the scheduler returning each network's public URL for a post, which both the YouTube video IDs and the Meta lookups depend on. If it does not, video IDs have to be added by hand with a small command;
- the YouTube per-video report fields and row caps;
- Meta per-post insight metrics and the media-ID lookup by permalink;
- click counts actually increasing after a real visit;
- every TikTok and LinkedIn column name.

## Limits you should know about

- **Attribution is approximate.** One post fans out to several networks but carries one short link, so clicks cannot be split by network. That would need a different link per network.
- **Click data is coarse.** Totals only, dated by collection day, bots included.
- **Only a few platforms have stats.** The cross-platform comparison is only as wide as the collectors that exist. Until Meta and TikTok data arrive it mostly shows YouTube.
- **Small samples.** Even with everything working, a few posts a day means weeks before a hook-style comparison means anything. The report's refusal to rank is a feature.

## Sources

- [YouTube Analytics API](https://developers.google.com/youtube/analytics)
- [Meta Graph API](https://developers.facebook.com/docs/graph-api) and [Instagram Platform](https://developers.facebook.com/docs/instagram-platform)
- [Linke API](https://api.linke.to/)
- [Shlink](https://shlink.io)
