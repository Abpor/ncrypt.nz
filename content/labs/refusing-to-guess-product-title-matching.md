---
title: 'Refusing to Guess: Matching Messy Shop Titles to a Product Catalogue'
slug: refusing-to-guess-product-title-matching
description: 'A title matcher that scored well was confidently wrong. The story of what broke, with the TypeScript rules and tests that replaced "best score wins".'
date: 2027-01-28
author: nCrypt Labs
category: Reliability
tags:
  - Data Matching
  - TypeScript
  - Ecommerce
  - Data Quality
status: draft
---

I was in the fastener aisle of the hardware store, holding two boxes of screws that looked identical and were not, when a client messaged me: "Why does the site say this box is a great deal?"

The client runs a price comparison site for trading card products. I had written the part that decides which product each shop is selling. So I stood there, squinting at two nearly identical boxes, reading about my software's failure to tell apart two nearly identical boxes.

It was not a great deal. It was one product wearing another product's price.

## Everybody names the same box differently

Shops write titles for shoppers, not for me. Take an invented card set called Skyforge. One sealed box of it might turn up as any of these:

```text
Skyforge Play Booster Box
SKYFORGE - Play Booster Display (Sealed)
Play Booster Box: Skyforge [English]
```

The catalogue has one row per real product. The matcher reads a title and picks the row it means. A person who knows the hobby does this without thinking. I do it by thinking a great deal, and then getting it wrong at scale.

## The version that sounded reasonable

My first matcher gave every candidate a score and took the best one above a threshold. Simplified, with example numbers, it was something like this:

```typescript
function scoreV1(title: Listing, row: Product): number {
  let score = 0;
  if (title.game === row.game) score += 30;
  if (title.type === row.type) score += 20;
  if (title.packaging === row.packaging) score += 20;
  score += sharedWords(title.name, row.name) * 2;
  return score;
}

function matchV1(title: Listing, rows: Product[]): Product | null {
  const ranked = rows
    .map((row) => ({ row, score: scoreV1(title, row) }))
    .sort((a, b) => b.score - a.score);

  return ranked.length > 0 && ranked[0].score >= 60 ? ranked[0].row : null;
}
```

It reads nicely. It even returns `null` when it isn't sure, which made me feel responsible.

Now do the sum I didn't do. Right game, right type, right packaging: 70 points. The threshold is 60. Every booster box in the game has passed the exam before anyone has read its name.

The words that tell two products apart, the only part that mattered, were worth pocket change on top.

## A small museum of confident mistakes

Once I went looking, the wrong matches had a certain charm:

- A **Collector** booster listing matched the **Play** booster. Those are different products at different prices.
- A box from one specific release matched the generic box of the same product line.
- A title ending in "III" matched the original set, because the catalogue wrote the sequel as "3".
- A "Booster Bundle" was filed as a "Booster Pack", because the rule for "booster" ran before the rule for "bundle".

Raising the threshold is the obvious fix, and it doesn't work. The wrong answers collect the same free points as the right ones. Turn the dial up and you lose both together.

A cleverer text comparison doesn't rescue you either. Fuzzy search libraries such as [Fuse.js](https://github.com/krisk/Fuse) are very good at forgiving typos. But "Skyforge Collector Booster Box" and "Skyforge Play Booster Box" aren't a typo apart. They're mostly the same words, and the one that differs is the whole point.

## Then I turned the list upside down

The last exhibit was the worst. Some scores were exactly tied.

What does the code do with a tie? Look at `matchV1` again. The sort leaves equal scores in the order they arrived, and then `ranked[0]` takes whoever is standing at the front.

So I reversed the candidates and ran it again. In every one of those ties, the winner changed.

I'd been treating those as answers. They were the order of rows in a list. I could have replaced that part of my matcher with a coin, and the coin would have been honest about it.

## Read the title before judging it

The rebuild starts by turning a title into facts. What follows is a compact reconstruction in [TypeScript](https://github.com/microsoft/TypeScript), in a file called `matcher.ts`. It assumes the rows are already narrowed to one game, with the game's name removed.

```typescript
export type Kind = "pack" | "bundle" | "box" | "case";
export type Edition = "play" | "collector";

export type Row = {
  id: string;
  name: string;
  kind: Kind;
  edition: Edition | null;
  release: string | null; // null means a generic product
};

const NUMERALS = new Map([["ii", "2"], ["iii", "3"], ["iv", "4"]]);

export function words(text: string): string[] {
  const clean = text.toLowerCase().replace(/['’]s\b/g, "");
  return (clean.match(/[\p{L}\p{N}]+/gu) ?? []).map((w) => NUMERALS.get(w) ?? w);
}

// Order matters: "booster" appears in nearly everything, so it goes last.
const KINDS: [Kind, RegExp][] = [
  ["bundle", /\bbundle\b/],
  ["case", /\bcase\b/],
  ["box", /\b(box|display)\b/],
  ["pack", /\b(pack|booster)\b/],
];

function kindOf(said: string[]): Kind | null {
  return KINDS.find(([, pattern]) => pattern.test(said.join(" ")))?.[0] ?? null;
}

function editionOf(said: string[]): Edition | null {
  if (said.includes("collector")) return "collector";
  if (said.includes("play")) return "play";
  return null;
}
```

Two museum pieces are dealt with already. "III" and "3" become the same word, and a bundle gets to be a bundle. I left out "I", "V" and "X", because a lone letter in a product title could mean almost anything.

## The bouncer comes before the judges

Here's the change that mattered most. **Impossible candidates are removed before anything is scored.**

In the old version, being the wrong edition cost a row a few points, which it could earn back by having lots of other words in common. Now it doesn't get into the building.

```typescript
// Words that never identify a product by themselves.
const NOISE = new Set([
  "booster", "box", "display", "pack", "bundle", "case", "sealed", "english",
]);

export function whyNot(title: string, row: Row): string | null {
  const said = words(title);

  if (kindOf(said) !== row.kind) return "different kind of product";

  const edition = editionOf(said);
  if (edition && edition !== row.edition) return "different edition";

  if (row.release && !words(row.release).every((w) => said.includes(w))) {
    return "title does not name this release";
  }

  const known = words(row.name);
  const extra = said.filter((w) => !known.includes(w) && !NOISE.has(w));
  if (extra.length > 0) return `row does not explain: ${extra.join(", ")}`;

  return null;
}
```

That last check is my favourite. If the title says something the row can't account for, the row is out. It's what stops a generic "Play Booster Box" from standing in for a Skyforge one: the row has no explanation for the word "Skyforge".

It also handles things I never thought of. A Japanese box leaves "japanese" unexplained, so it won't quietly borrow the English price.

It's strict, and sometimes it will be silly. A harmless "36" in a title is enough to refuse a perfectly good match. But the function returns a reason, so a person can read the refusals and teach it a new harmless word. I'd much rather maintain a list of words than a list of apologies.

## A tie is a question, not an answer

Only the survivors get a score, and the score now has a humble job: how much of the row's name did the title actually mention?

```typescript
export type Verdict =
  | { status: "matched"; id: string }
  | { status: "review"; ids: string[] }
  | { status: "unmatched" };

function coverage(title: string, row: Row): number {
  const said = words(title);
  const naming = words(row.name).filter((w) => !NOISE.has(w));
  if (naming.length === 0) return 0;
  return naming.filter((w) => said.includes(w)).length / naming.length;
}

export function matchTitle(title: string, rows: Row[]): Verdict {
  const scored = rows
    .filter((row) => whyNot(title, row) === null)
    .map((row) => ({ id: row.id, score: coverage(title, row) }));

  if (scored.length === 0) return { status: "unmatched" };

  const top = Math.max(...scored.map((s) => s.score));
  const best = scored.filter((s) => s.score === top);

  if (best.length > 1 || top < 1) {
    return { status: "review", ids: best.map((b) => b.id).sort() };
  }
  return { status: "matched", id: best[0].id };
}
```

Give it "Skyforge Booster Box" and both the Play box and the Collector box survive, with equal scores. The shop hasn't said which one it means. The old code would have picked one with a straight face. This one hands both to a person.

And if nothing survives, the answer is `unmatched`. That used to feel like failure to me. But sometimes the right product simply isn't in the catalogue yet, and then "unmatched" is the correct answer. It's the only correct answer.

## Tests that try to embarrass me

Most of my old tests asked, "Does it find the right one?" The useful question is, "Can I trick it into the wrong one?" Here's a set for [Vitest](https://github.com/vitest-dev/vitest), in `matcher.test.ts`:

```typescript
import { expect, it } from "vitest";
import { matchTitle, type Row } from "./matcher";

const rows: Row[] = [
  { id: "sky-play-box", name: "Skyforge Play Booster Box", kind: "box", edition: "play", release: "Skyforge" },
  { id: "sky-coll-box", name: "Skyforge Collector Booster Box", kind: "box", edition: "collector", release: "Skyforge" },
  { id: "sky3-play-box", name: "Skyforge 3 Play Booster Box", kind: "box", edition: "play", release: "Skyforge 3" },
  { id: "any-play-box", name: "Play Booster Box", kind: "box", edition: "play", release: null },
  { id: "sky-play-pack", name: "Skyforge Play Booster Pack", kind: "pack", edition: "play", release: "Skyforge" },
  { id: "sky-bundle", name: "Skyforge Booster Bundle", kind: "bundle", edition: null, release: "Skyforge" },
];

const mustNeverMatch: [string, string][] = [
  ["Skyforge Collector's Booster Box", "sky-play-box"],
  ["Skyforge III Play Booster Box", "sky-play-box"],
  ["Skyforge Play Booster Box", "any-play-box"],
  ["Skyforge Booster Bundle", "sky-play-pack"],
];

it.each(mustNeverMatch)("%s is never %s", (title, id) => {
  expect(matchTitle(title, rows)).not.toEqual({ status: "matched", id });
});

it("still finds the right one", () => {
  expect(matchTitle("SKYFORGE III - Play Booster Display (Sealed)", rows))
    .toEqual({ status: "matched", id: "sky3-play-box" });
});

it("admits when the product is missing", () => {
  expect(matchTitle("Skyforge IV Play Booster Box", rows))
    .toEqual({ status: "unmatched" });
});

it("does not care about row order", () => {
  const upsideDown = [...rows].reverse();
  const titles = [...mustNeverMatch.map(([title]) => title), "Skyforge Booster Box"];
  for (const title of titles) {
    expect(matchTitle(title, upsideDown)).toEqual(matchTitle(title, rows));
  }
});
```

Run them from the project folder:

```bash
npx vitest run
```

The "still finds the right one" test matters more than it looks. Without it, a matcher that refuses everything would pass the rest with flying colours. I've met people like that.

## Fewer lies, more matches

I expected all this refusing to cost us matches. On a sample of 48 listings from one shop, the old matcher had made 9. Four of them were wrong.

The new one made 15, and all 15 checked out. The rest stayed unmatched.

That's one shop and a small sample, so read it as a direction and not a benchmark. Still, I'd braced for a trade, and on that sample there wasn't one.

I'd also missed how flattering "9 matches" had sounded. A single total puts the good and the bad in the same bucket. If you check a sample by hand, count them apart:

```typescript
import { matchTitle, type Row } from "./matcher";

// expected: the id a person chose, or null if the product is not in the catalogue
type Checked = { title: string; expected: string | null };

export function tally(sample: Checked[], rows: Row[]) {
  const count = { right: 0, wrong: 0, missed: 0, rightlyRefused: 0 };
  for (const { title, expected } of sample) {
    const verdict = matchTitle(title, rows);
    if (verdict.status === "matched") {
      count[verdict.id === expected ? "right" : "wrong"]++;
    } else {
      count[expected === null ? "rightlyRefused" : "missed"]++;
    }
  }
  return count;
}
```

Watch `wrong` most closely. A missed match is a gap. A wrong match is a lie with a price on it.

## What I'd do first next time

1. Write down the pairs that must never match, using real titles, before writing any matching code.
2. Run everything with the candidate list reversed. If an answer changes, stop.
3. Count wrong matches separately from missed ones.

As for the hardware store: two candidates, near-identical labels, and not enough information to choose between them. I knew the proper procedure by then. A tie selects nothing, and it goes to a person.

Unfortunately, the person was me. I bought both boxes.
