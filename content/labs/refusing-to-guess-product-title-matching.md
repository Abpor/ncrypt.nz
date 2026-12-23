---
title: 'Refusing to Guess: Matching Messy Shop Titles to a Product Catalogue'
slug: refusing-to-guess-product-title-matching
description: 'A title matcher that scored well was confidently wrong. What broke, and the rules that replaced "best score wins".'
date: 2027-02-09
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

The client runs a price comparison site for trading card products. The "great deal" was one product wearing another product's price.

## The job

Each shop writes product titles its own way. The catalogue has one row per real product. A matcher has to decide which row a title means, or say that it cannot.

The first version scored every candidate and took the best one above a threshold. It sounded reasonable.

## Why the score lied

Every candidate from the same game, of the same type and the same packaging earned enough points to pass the threshold before a single identifying word was compared. The words that actually told two products apart were worth very little on top.

So the matcher was confidently wrong:

- A **Collector** booster listing matched the **Play** booster. They are different products at different prices.
- A release-specific box matched the generic box of the same product line.
- A title ending in "III" matched the original set, because the catalogue wrote the sequel as "3".
- A "Booster Bundle" was classified as a "Booster Pack", because the rule for the word "booster" ran before the rule for "bundle".
- Some scores tied exactly. Reversing the order of the candidates changed the winner in every one of those ties.

The last one is the worst. A result that depends on row order is not a result.

## The rules that fixed it

**Remove impossible candidates before scoring.** If the title says Collector, every Play candidate is out. The same applies to pack versus box, and to one release versus another. No amount of word overlap can bring them back.

**A generic row cannot stand in for a specific title.** If the title names a release, a product without that release is not a match.

**A tie selects nothing.** It goes to a person.

**Missing is an answer.** If the right product is not in the catalogue yet, the correct result is "unmatched".

On the sample from one shop, 48 listings, the matches went from 9 to 15. Four of the original 9 were wrong. All 15 new ones checked out, and the rest stayed unmatched. That is one shop and a small sample, so read it as a direction, not a benchmark.

## What I would do first next time

1. Write down the pairs that must never match, using real titles.
2. Test with the candidate list reversed. If the answer changes, stop.
3. Count wrong matches separately from missed ones. A missed match is a gap. A wrong match is a lie with a price on it.

I bought both boxes of screws.
