---
title: 'A Polite Scraper: One Queue per Shop, and Stop Means Stop'
slug: a-polite-scraper
description: 'Collecting prices from many small shops without hammering them: per-shop request lanes, adaptive delays, product feeds and clear stop rules.'
date: 2027-02-11
author: nCrypt Labs
category: Automation
tags:
  - Web Scraping
  - Shopify
  - WooCommerce
  - Automation
status: draft
---

I had just lost a tennis set to someone who never once hurried. Still catching my breath, I read a client's message: "One of the shops is refusing us."

The client compares prices across many small shops. Those shops are the whole product. Annoy them and there is nothing left to compare.

## One lane per shop

Several jobs wanted the same shop at once: finding new products, refreshing prices and checking for dead links. Each was polite alone. Together they were not.

Now every request to a shop goes through that shop's lane. One job at a time, with a gap between requests, shared by every process on the machine.

The gap learns. A "too many requests" answer (HTTP 429) doubles it. Clean responses shrink it back slowly.

## Ask for the feed, not the pages

Many shops publish their catalogue in a machine-readable form:

- Shopify collections can be read as JSON, with price and stock for many products per request.
- WooCommerce has a public Store API that does the same.
- Sitemaps often carry a last-modified date per product, so unchanged pages can be skipped.

One feed request can replace hundreds of page loads. The skip rule still rereads everything at least daily, because a last-modified date is a claim, not proof.

Check before trusting a feed. Some shops bump every date at once. One large catalogue was rebuilt with new product IDs, and everything that relied on the old ones quietly stopped matching. Shopify also stops paging a collection at 25,000 products.

## When to stop

The rules are short:

- Identify yourself honestly in the User-Agent.
- Respect `robots.txt`.
- A 403 or a repeated 429 means stop.
- No disguises, no rotating addresses, no working around blocks.

A shop that says no has answered the question. The site shows fewer prices, and that is fine.

## What a failure must never do

A failed fetch never overwrites the last good price. It is recorded as a failure, and the old value ages visibly. A removed product needs real evidence, such as a 404, not one bad afternoon.

I did not win the next set either.
