---
title: '8 MB to 148 KB: The Page That Sent Everything at Once'
slug: eight-megabytes-to-148-kilobytes
description: 'A category page grew with the catalogue until it was 8 MB of HTML. The fix was to stop sending everything.'
date: 2027-02-02
author: nCrypt Labs
category: Reliability
tags:
  - Performance
  - NextJS
  - Web Development
status: draft
---

I was in a coffee queue, behind someone ordering for an entire office, when a client sent me a screenshot of a page that was still loading.

A screenshot is a cruel way to report a slow page. It never finishes. I looked at it, looked up at the counter, where we had reached the third oat flat white, and decided I had time to investigate.

The client runs a price comparison site for games, built with [Next.js](https://github.com/vercel/next.js). Each game has its own page, and that page lists the products for that game. This one was meant to list all of them. It was doing exactly what it had been told, which is how most of my worst bugs behave.

## I blamed the server, because it wasn't there to defend itself

Slow page, so slow server. That was my first thought: a tired database query, a missing index, something I could fix and look clever about.

You can test that theory with one command. `curl` will tell you when the first byte arrived, when the last one did, and how many there were:

```bash
curl -sL -o /dev/null \
  -w 'first byte: %{time_starttransfer}s\ntotal:      %{time_total}s\nsize:       %{size_download} bytes\n' \
  https://example.com/games/some-game
```

I had been thinking about the first two lines. The third one was the story:

```text
size:       8004026 bytes
```

Eight million bytes. Not the images, scripts or fonts. That was the HTML, the bit that's supposed to be the light part.

Server timings alone won't show you this. The server can finish its work, dust off its hands and report a good day, while a phone at the other end is still taking delivery.

## Nobody had changed a thing

The natural next question was "who broke it?", and the awkward answer was nobody.

The page code would have looked something like this, and I'd have approved it without putting my cup down:

```tsx
// app/games/[slug]/page.tsx
import { sql } from "@/lib/db";
import { ProductCard } from "@/components/product-card";

type Product = { id: number; name: string; price: string };

export default async function GamePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const products = await sql<Product[]>`
    SELECT id, name, price
    FROM products
    WHERE game_slug = ${slug}
    ORDER BY name, id
  `;

  return (
    <main>
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </main>
  );
}
```

(The `sql` helper here is [Postgres.js](https://github.com/porsager/postgres), but any database library lets you make this mistake.)

It's tidy and readable. It also has no upper limit. When it was written, "every product" was a short list. Then the catalogue grew by thousands of rows, and the page grew with it, a little at a time, without a single commit to blame.

That query should have had a `LIMIT`. What it had was optimism.

## Counting the cards

To be sure the list was the culprit, you can count how often a product link turns up in the HTML:

```bash
curl -sL https://example.com/games/some-game \
  | grep -o 'href="/products/' \
  | wc -l
```

If that number looks like a stocktake, you've found your problem.

You can also ask the database which page is going to embarrass you next:

```sql
SELECT game_slug, count(*) AS products
FROM products
GROUP BY game_slug
ORDER BY products DESC
LIMIT 10;
```

I like this query because it's a list of future screenshots, sorted by urgency.

## Three fixes that feel like fixes

Before the real one, a short tour of the tempting ones.

**Compress it.** Do turn on compression. Repetitive HTML squashes beautifully. But the browser has to unpack it at the other end, and then it still has thousands of cards to parse and lay out. A flat-packed wardrobe is easier to deliver, but it's still a wardrobe when you've built it.

**Lazy-load the images.** Also worth doing, and it does nothing here. The images were never in those 8 MB. The markup describing them was.

**Hide most of it.** This is the sneaky one. You keep the full list, hand it to a client component, and show the first few with a "Show more" button:

```tsx
"use client";

import { useState } from "react";
import { ProductCard } from "@/components/product-card";

type Product = { id: number; name: string; price: string };

// Looks like 24 products. Ships all of them.
export function ProductList({ products }: { products: Product[] }) {
  const [shown, setShown] = useState(24);

  return (
    <>
      {products.slice(0, shown).map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
      <button onClick={() => setShown(shown + 24)}>Show more</button>
    </>
  );
}
```

On screen it's perfect. But Next.js has to send a client component's props to the browser, so the whole catalogue still travels, written into the page as data. You've tidied the room by pushing everything under the bed.

That's why I trust the byte count over my eyes.

## The fix was a number, and the number was 24

The page now fetches 24 products, says how many there are, and links to the full catalogue for the rest. A typical version:

```tsx
// app/games/[slug]/page.tsx
import Link from "next/link";
import { sql } from "@/lib/db";
import { ProductCard } from "@/components/product-card";

type Product = { id: number; name: string; price: string };

const PREVIEW = 24;

export default async function GamePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  const [products, [{ total }]] = await Promise.all([
    sql<Product[]>`
      SELECT id, name, price
      FROM products
      WHERE game_slug = ${slug}
      ORDER BY name, id
      LIMIT ${PREVIEW}
    `,
    sql<{ total: number }[]>`
      SELECT count(*)::int AS total
      FROM products
      WHERE game_slug = ${slug}
    `,
  ]);

  return (
    <main>
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}

      {total > PREVIEW && (
        <Link href={`/catalogue?game=${encodeURIComponent(slug)}`}>
          See all {total} products
        </Link>
      )}
    </main>
  );
}
```

The important part is where the `LIMIT` lives. It's in the database query, so the other few thousand rows never leave the database, let alone reach a phone.

The catalogue page needs the same restraint, or you've just moved the 8 MB next door:

```tsx
// app/catalogue/page.tsx (the part that matters)
const { game = "", page = "1" } = await searchParams;

const PAGE_SIZE = 24;
const wanted = Number.parseInt(String(page), 10) || 1;
const current = Math.min(Math.max(wanted, 1), 10_000);

const products = await sql<Product[]>`
  SELECT id, name, price
  FROM products
  WHERE game_slug = ${String(game)}
  ORDER BY name, id
  LIMIT ${PAGE_SIZE}
  OFFSET ${(current - 1) * PAGE_SIZE}
`;
```

Two small things earn their keep. Sorting by `id` as well as `name` means two products with the same name can't swap places between pages. And real links to numbered pages give both people and search engines a way to reach product number 2,000, which a clever button may not.

Then I measured again:

```text
before: 8004026 bytes
after:   148273 bytes
```

That's about 54 times smaller. There's no new framework, no cache layer and no diagram with arrows. We stopped posting the whole warehouse to people who had asked to see the shop window.

## Teaching the build to complain before the client does

What bothered me most wasn't the size. It was that a person had to notice it. The page had been putting on weight in plain sight, and nothing was checking.

So give your pages a budget. Put your busiest URLs in `pages.txt`, one per line, and run something like this on a schedule:

```bash
#!/usr/bin/env bash
set -euo pipefail

limit=500000   # bytes of uncompressed HTML
failed=0

while read -r url; do
  bytes=$(curl -fsSL "$url" | wc -c)
  if (( bytes > limit )); then
    echo "TOO BIG  $bytes  $url"
    failed=1
  else
    echo "ok       $bytes  $url"
  fi
done < pages.txt

exit "$failed"
```

The limit is an example. Pick one a bit above your healthiest big page. `curl` doesn't ask for compression unless you tell it to, which is handy here: you see the page's true weight, not its weight while holding its breath.

Run it against the live site, not only when you deploy. This bug didn't arrive in a deploy. It arrived in the data.

And when you review a page, ask one question: which number in here grows when the business does well? If the answer is "the whole list", paginate it now, while it's still a boring job.

## A progress bar with nothing to do

Being fast and feeling fast are separate jobs, so I also added a thin bar across the top of the site that starts moving the moment you click. It tells people that the click landed.

With [NProgress](https://github.com/rstacruz/nprogress), a small version looks like this:

```tsx
"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import NProgress from "nprogress";
import "nprogress/nprogress.css";

export function ClickProgress() {
  const pathname = usePathname();
  const search = useSearchParams();

  // The new page has arrived
  useEffect(() => {
    NProgress.done();
  }, [pathname, search]);

  // A link was clicked
  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element).closest<HTMLAnchorElement>("a[href]");
      if (!link || link.hasAttribute("download")) return;
      if (link.target && link.target !== "_self") return;

      const to = new URL(link.href);
      const here = window.location;
      if (to.origin !== here.origin) return;
      if (to.pathname === here.pathname && to.search === here.search) return;

      NProgress.start();
    }

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
```

Put it in the root layout inside `<Suspense fallback={null}>`, because `useSearchParams` wants a boundary on statically rendered pages.

I was rather pleased with that bar. I also hardly ever see it. The pages now answer so quickly that it barely gets out of bed, which is the best thing that can happen to a progress bar.

I looked up from my phone, ready to be congratulated by somebody. Nobody had moved. The whole office order was being made at once, every cup of it, while the rest of us waited for one coffee each.

I knew exactly how that phone had felt.
