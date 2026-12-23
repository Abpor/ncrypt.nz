---
title: '8 MB to 148 KB: The Page That Sent Everything at Once'
slug: eight-megabytes-to-148-kilobytes
description: 'A category page grew with the catalogue until it was 8 MB of HTML. The fix was to stop sending everything.'
date: 2027-02-16
author: nCrypt Labs
category: Reliability
tags:
  - Performance
  - NextJS
  - Web Development
status: draft
---

I was waiting for coffee, behind someone ordering for an entire office, when a client sent a screenshot of a page still loading. I had time to look into it.

The client's price comparison site has a page per game. One of them listed every product for that game.

## Why nobody noticed

When the page was built, "every product" was a short list. Then the catalogue grew by thousands of rows. The page code did not change. The page did.

By then it was 8,004,026 bytes of HTML. Server timings alone do not show that. The phone on the other end had to receive and draw it.

## The fix

The page now shows 24 products and links to the full catalogue views for the rest. It dropped to 148,273 bytes.

Nothing clever: no new framework, no cache layer.

## How to catch yours

Measure the size of the response, not only the time:

```bash
curl -s https://example.com/your-page | wc -c
```

Then ask which number in that page grows when your data grows. If the answer is "the whole list", paginate before it matters.

Perceived speed is a separate job. On the same site I also added a thin progress bar on click. Pages now answer so fast that it is hardly ever visible, which is the best thing that can happen to a progress bar.

The office order was still being made.
