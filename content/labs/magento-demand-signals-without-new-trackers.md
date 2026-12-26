---
title: 'Finding Out What Customers Want Without Adding Another Tracker'
slug: magento-demand-signals-without-new-trackers
description: 'Magento Open Source already records searches, views and restock requests. Turning it on responsibly for a small New Zealand shop: notice first, totals only, a purge job.'
date: 2027-03-16
author: nCrypt Labs
category: Reliability
tags:
  - Magento
  - Privacy
  - Self Hosting
  - Automation
status: draft
---

I wanted to know what customers were looking for and not finding. My first instinct was to build something. My second was to check whether Magento had been quietly doing it since before I had the idea.

It had, mostly. It just wasn't switched on.

## What is already in the box

Magento Open Source keeps a search terms log, including how many results each search returned. A search with no results is a customer telling you what to stock, in their own words.

It can also record product views, cart adds and wishlist adds, and offer a "tell me when it is back" email on sold-out products. These are settings:

```text
reports/options/enabled
reports/options/product_view_enabled
reports/options/product_to_cart_enabled
reports/options/product_to_wishlist_enabled
catalog/productalert/allow_stock
cataloginventory/options/show_out_of_stock
```

The last one matters. A restock request is only possible if the sold-out product is still visible. It also changes what the shop looks like, so decide that on purpose.

Restock emails need Magento's cron to be running. Without it the button collects hopes and sends nothing.

## Privacy page first, switch second

Some of those records link to a signed-in customer, and otherwise to a temporary visitor number. That is personal information, and the New Zealand Privacy Act 2020 expects you to say what you collect, why, how long you keep it and how someone can ask about it.

I am not a lawyer and this is not legal advice. The order I used was simple: publish the privacy page text, then run the script. The script refuses to continue until you type `yes` to confirm the page is live.

That is an honour system, and I am the only one on it. It still stopped me doing things backwards, because being asked by your own script whether you did the paperwork is surprisingly hard to lie to.

It also prints the previous values of every setting before changing them, so there is a way back.

## "24 months" has to be code

My privacy text says activity, search and stock-alert records are deleted after 24 months. I did not find a built-in Magento job that does that, so a sentence on a web page was about to be a promise with nobody assigned to it.

A small module runs one delete per table, nightly:

```php
private const TABLES = [
    'report_event' => 'logged_at',
    'report_viewed_product_index' => 'added_at',
    'report_compared_product_index' => 'added_at',
    'search_query' => 'updated_at',
    'product_alert_stock' => 'add_date',
];
```

The comment above it says to change the number of months and the privacy page together.

One honest limit: collection is new, so nothing is old enough to be deleted yet. The job is written and scheduled. It has not had the chance to prove itself.

## A report with no people in it

The demand report reads the shop database and prints totals:

- searches that found nothing
- the most common searches
- products that are wanted but out of stock
- products with the most views and cart adds
- what actually sold
- how many people are waiting for each restock

It prints no names, emails or visitor numbers, because I don't need them to decide what to order.

It ends with a line showing when background jobs last succeeded. If cron has died, the restock emails and the clean-up have died with it, and I would like to hear that from the report and not from a customer.

## What it cannot tell me

It only sees my own shop. It says nothing about people who never arrived, or what they bought somewhere else. A new shop will also have small numbers, and three searches for something is an anecdote, not a market.

Still, it is a better anecdote than the one I was using, which was whatever I happened to like that week.
