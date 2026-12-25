---
title: 'A Polite Scraper: One Queue per Shop, and Stop Means Stop'
slug: a-polite-scraper
description: 'A shop refused our price scraper, so I taught it manners: one shared queue per shop, delays that adapt, product feeds instead of pages, and a stop that sticks.'
date: 2027-02-11
author: nCrypt Labs
category: Automation
tags:
  - Web Scraping
  - Python
  - Shopify
  - WooCommerce
  - Automation
status: draft
---

I had just lost a tennis set to someone who never once hurried. I'd sprinted, lunged and grunted. They had strolled about, returning everything, like someone watering a garden.

Still catching my breath, I picked up my phone and found a message from a client: "One of the shops is refusing us."

The client runs a site that compares prices across many small shops. My scraper visits those shops and collects the prices. Without them, the site is a very tidy table of nothing. And many of them are small businesses, where the person who notices a badly behaved bot may also be the person packing the orders.

So this wasn't really a technical fault. We'd been asked to leave.

## Everyone was polite, which was the problem

My first thought was that it couldn't be us. I'd put pauses in! Every job waited nicely between requests.

Every job. There were several. One looked for new products, one refreshed prices, and one checked for dead links. Each had lovely manners and no idea the others existed. When all three fancied the same shop at once, the shop didn't meet three polite visitors. It met one rude one with three heads.

A delay inside each script only limits that script. The shop feels the total.

What I needed was the thing every bakery worked out long ago: one queue, and everybody stands in it.

## One lane per shop

Now every request to a shop goes through that shop's lane. Only one job is served at a time, there's a gap after each request, and the lane is shared by every process on the machine.

That last part rules out a variable in memory, because separate processes can't see it. On a single Linux box, a locked file does the job without any extra servers. Here's a simplified version, in a file called `lane.py`, using [Requests](https://github.com/psf/requests):

```python
import fcntl
import json
import time
from contextlib import contextmanager
from pathlib import Path

import requests

LANES = Path("/var/lib/pricebot/lanes")
MIN_GAP, MAX_GAP = 2.0, 300.0   # seconds
MAX_STRIKES = 3

session = requests.Session()
session.headers["User-Agent"] = "ExamplePriceBot/1.0 (+https://example.com/bot)"


class ShopSaidNo(Exception):
    """Stop. A person decides what happens next."""


class TryLater(Exception):
    """Slow down and come back another time."""


@contextmanager
def lane(shop):
    LANES.mkdir(parents=True, exist_ok=True)
    with open(LANES / f"{shop}.json", "a+") as f:
        fcntl.flock(f, fcntl.LOCK_EX)      # wait here for our turn
        f.seek(0)
        state = {"gap": MIN_GAP, "next_ok": 0, "strikes": 0, "stopped": None}
        state.update(json.loads(f.read() or "{}"))
        try:
            yield state
        finally:
            f.seek(0)
            f.truncate()
            json.dump(state, f)            # closing the file frees the lane
```

The file is both the lock and the memory. If the price job learns that a shop is feeling fragile, the dead link job knows it too.

`shop` is a short ID that I choose, such as `shop-042`, rather than the hostname from the URL. Otherwise `example.com` and `www.example.com` get a lane each, and we're back to a visitor with two heads.

## Teaching it to take a hint

How long should the gap be? I don't know, and neither do you. A gap that one shop never notices could be a nuisance to another.

Luckily, shops can tell you. HTTP status 429 means "too many requests", which is about as clear as feedback gets. So the gap learns: a 429 doubles it, and clean responses shrink it back slowly.

```python
def polite_get(shop, url, **kwargs):
    with lane(shop) as s:
        if s["stopped"]:
            raise ShopSaidNo(f"{shop}: {s['stopped']}")

        time.sleep(max(0, s["next_ok"] - time.time()))
        try:
            r = session.get(url, timeout=30, **kwargs)
        finally:
            s["next_ok"] = time.time() + s["gap"]

        if r.status_code == 403:
            s["stopped"] = "403 Forbidden"
            raise ShopSaidNo(f"{shop}: {s['stopped']}")

        if r.status_code == 429:
            s["strikes"] += 1
            s["gap"] = min(s["gap"] * 2, MAX_GAP)
            hint = r.headers.get("Retry-After", "0")
            wait = int(hint) if hint.isdigit() else 3600
            s["next_ok"] = time.time() + max(s["gap"], wait)
            if s["strikes"] >= MAX_STRIKES:
                s["stopped"] = "repeated 429"
                raise ShopSaidNo(f"{shop}: {s['stopped']}")
            raise TryLater(shop)

        if r.ok:
            s["strikes"] = 0
            s["gap"] = max(MIN_GAP, s["gap"] * 0.95)
        return r
```

The lopsidedness is deliberate. With these example numbers, one complaint doubles the gap, and it takes about fourteen clean answers to earn that back. Trust works much the same way with people.

If the shop sends a `Retry-After` header, that wins whenever it's longer than our own gap. When someone tells you exactly how long to go away for, you don't need an algorithm.

If you're starting from scratch, [Scrapy](https://github.com/scrapy/scrapy) has an AutoThrottle extension that adapts its delays too. It works within one crawl, though, so several separate crawls can still gang up on a shop.

## I was reading the menu one dish at a time

With the queue sorted, I had a more embarrassing question. Why were we making so many requests in the first place?

Loading a full product page, with its photos, reviews and "you may also like", just to read one price is like borrowing a library book to check the page number. Many shops already publish the catalogue in a form meant for machines.

On Shopify, a collection can usually be read as JSON, up to 250 products at a time:

```python
def shopify_products(shop, base, collection="all"):
    for page in range(1, 101):
        r = polite_get(shop, f"{base}/collections/{collection}/products.json",
                       params={"limit": 250, "page": page})
        r.raise_for_status()
        products = r.json()["products"]
        if not products:
            return
        for p in products:
            for v in p["variants"]:
                yield p["handle"], v["id"], v["price"], v["available"]
    raise RuntimeError(f"{shop}: hit the paging limit, split by collection")
```

That `101` isn't a round number that slipped. Shopify stops paging a collection at 25,000 products, which is 100 pages of 250. A loop that ends there without a word looks exactly like success, so this one complains.

[WooCommerce](https://github.com/woocommerce/woocommerce) has a public Store API that does a similar job:

```python
from decimal import Decimal


def woo_products(shop, base):
    page = 1
    while True:
        r = polite_get(shop, f"{base}/wp-json/wc/store/v1/products",
                       params={"per_page": 100, "page": page})
        r.raise_for_status()
        for p in r.json():
            money = p["prices"]
            if money["price"]:
                price = Decimal(money["price"]).scaleb(-money["currency_minor_unit"])
                yield p["id"], p["name"], price, p["is_in_stock"]
        if page >= int(r.headers.get("X-WP-TotalPages", 1)):
            return
        page += 1
```

Mind the money. The Store API gives prices in the currency's smallest unit, so `1999` means 19.99. Skip that line and every bargain on your site becomes a luxury item.

One feed request can stand in for hundreds of page loads. The politest request is the one you never send.

## "Last modified" is a claim, not a confession

Some shops have no handy feed, but they do have a sitemap, and sitemaps often carry a last-modified date for each product. If the date hasn't changed, skip the page. Lovely!

I trust that date about as far as I trust my second serve. So the skip has an expiry, and everything is reread at least daily:

```python
from datetime import datetime, timedelta, timezone


def should_read(lastmod, seen_lastmod, last_read_at):
    if last_read_at is None or lastmod is None:
        return True
    if lastmod != seen_lastmod:
        return True
    return datetime.now(timezone.utc) - last_read_at >= timedelta(days=1)
```

The dates can mislead in the other direction too. Some shops bump every date at once, so the entire catalogue claims to be new, and the clever skip skips nothing.

Then there was the catalogue that changed its identity. One large shop's catalogue was rebuilt, and every product came back with a new ID. The feed worked. The prices were right. But everything that relied on the old IDs quietly stopped matching.

There's no error for that. You have to go looking, with a check something like this:

```python
def check_ids(shop, known, seen):
    if known and len(known & seen) / len(known) < 0.5:
        raise RuntimeError(f"{shop}: most known IDs have vanished, check the feed")
```

If half your friends don't recognise you overnight, it's worth asking whether you've changed or they have.

## The rule with no clever version

Which brings me back to the shop that was refusing us.

There's a whole genre of advice for this moment. Pretend to be a browser. Rotate your addresses. Try again from somewhere else. All of it treats "no" as a puzzle.

It isn't a puzzle. It's an answer. So the rules are short:

- Identify yourself honestly in the User-Agent, with a page that says who you are.
- Respect `robots.txt`.
- A 403 or a repeated 429 means stop.
- No disguises, no rotating addresses, no working around blocks.

For `robots.txt` I'd use [Protego](https://github.com/scrapy/protego), because it understands the wildcards that real shops put in their rules. The check goes through the lane like everything else:

```python
from protego import Protego


def load_rules(shop, base):
    r = polite_get(shop, f"{base}/robots.txt")
    if r.status_code >= 500:
        raise TryLater(shop)      # can't read the rules, so don't guess
    return Protego.parse(r.text if r.ok else "")


def allowed(rules, url):
    return rules.can_fetch(url, "ExamplePriceBot")
```

Load the rules once per run, and ask `allowed()` before each URL, feeds included.

Look back at `polite_get` and you'll see that nothing in it ever clears `stopped`. That's not an oversight. Every job sees the stop, and no job can talk itself out of it. Only a person can, ideally after a friendly conversation with the shop.

It costs us something. The site shows fewer prices. That's fine.

## A bad afternoon is not a price

A refusal leaves one more trap. What happens to the prices we already had?

The worst answers are the easy ones: write a zero, write a blank, or decide the product is gone. A failed fetch tells you about the fetch. It tells you nothing about the product.

So a success and a failure touch different columns. A typical version in SQL:

```sql
-- We read a price
UPDATE offers
SET price = :price, price_seen_at = CURRENT_TIMESTAMP,
    last_error = NULL, last_tried_at = CURRENT_TIMESTAMP
WHERE id = :id;

-- We didn't. Note that price and price_seen_at are left alone.
UPDATE offers
SET last_error = :error, last_tried_at = CURRENT_TIMESTAMP
WHERE id = :id;
```

The last good price stays, and `price_seen_at` lets it age in public. "Seen three days ago" is honest. A fresh-looking wrong price isn't.

Removing a product needs real evidence, such as a 404 on its own page. A timeout is just somebody having a bad afternoon, and I've had a few of those on court.

## Never once hurried

I'd started out thinking that a good scraper was a fast one with some pauses added as an apology. The version we have now asks for less, waits its turn, slows down when it's told to, and leaves when it's asked.

It took me embarrassingly long to notice who it reminded me of: somebody strolling about the baseline, never rushing, getting everything back.

I did not win the next set either.
