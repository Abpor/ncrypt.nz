---
title: 'My Shop Raised a Security Alert. The Intruder Was Me'
slug: magento-daily-integrity-check-first-alert
description: 'A small daily integrity check for a Magento shop: hash the code, fingerprint the database, compare with a known-good baseline, and expect to catch yourself first.'
date: 2027-03-13
author: nCrypt Labs
category: Security
tags:
  - Magento
  - Security
  - Self Hosting
  - Reliability
status: draft
---

The message said the security check had found 15 changed lines on my shop.

That is a sentence with real power. It can end an evening. In this case the culprit was quickly identified as a man with full access, a recent interest in branding and a poor memory of what he'd done the day before. Me.

## What the check does

The idea is older than Magento. Record what the shop looks like when you believe it is good. Later, record it again and compare.

The files are the easy half. Hash the code directories and keep the list:

```bash
cd /srv/shop/src
find app bin lib pub setup vendor composer.json composer.lock \
  \( -path pub/static -o -path pub/media \) -prune \
  -o \( -type f -o -type l \) -print0 |
  sort -z | xargs -0r sha256sum
```

Built assets and product images change during normal trading, so they are left out. That leaves a hole exactly where an uploaded file would land, so a second pass looks only for things that have no business among the uploads:

```bash
find pub/media pub/static -type f \
  \( -iname '*.ph*' -o -iname '.htaccess' \) -print0 |
  sort -z | xargs -0r sha256sum
```

I also list scripts, HTML and SVG files under `pub/media`, for the same reason.

## Files are only half the shop

A Magento shop can be changed without touching a single file. Page content, header snippets and admin accounts all live in the database.

So a short read-only PHP script prints one line per thing an intruder would want to change:

- settings that contain `<script>` or `<iframe>`, plus design and base URL settings
- every CMS page and block, marked if it contains a script
- every admin user and whether it is active
- every integration and its status

Settings and content are hashed, not printed. The report can then travel to a chat channel without carrying the shop's configuration with it.

## The comparison is deliberately dull

```bash
if diff <(sort baseline) <(sort latest) > changes; then
  echo 'No changes.'
else
  grep -E '^[<>]' changes
  exit 1
fi
```

`<` is what was there, `>` is what is there now. There is no scoring and no cleverness. A schedule runs it daily and sends an alert if the exit code is not zero.

## The first real alert

The 15 lines were the previous day's brand and search-engine edits: page titles, content and a few files. All intended. I read the list, matched it to the work, and recorded a new baseline.

The new baseline held 78,392 items and the next check came back clean.

This is the unglamorous part of the design. The check cannot tell a deployment from a break-in. It can only say that something is different, and hand the question to a person who knows what was supposed to change.

## Three things I would tell myself

**Re-record the baseline as the last step of every deploy.** If you don't, your alert is a reminder that you did work, and you will learn to ignore it.

**Read before you re-record.** A baseline taken from a compromised shop makes the compromise look normal, for good. My script says so every time it records one, which is mildly insulting and entirely correct.

**Keep it read-only.** It changes nothing on the shop. Something that runs with root access every day should have the smallest possible set of ways to surprise me. It already has one, and I am it.

## What this is not

It will not stop an attack, and it will not notice something that only lives in memory or in a session store. It is not a replacement for patching, backups or a firewall rule. It answers one narrow question, once a day: has anything changed since I last looked properly?

For a small shop with one owner, that question had no answer at all before. Now it does, even when the answer is "yes, and it was you".
