---
title: 'What Microsoft Clarity Records About Your Visitors, and How to Stop It'
slug: microsoft-clarity-session-recordings-ai-summaries
description: 'Microsoft Clarity replays a visitor''s mouse, scrolls and clicks, then adds an AI summary of the session. What it showed on our own site, and how a visitor can block it.'
date: 2026-12-23
author: nCrypt Labs
category: Security
tags:
  - Privacy
  - Analytics
  - Microsoft Clarity
  - Heatmaps
  - Ad Blocking
  - Web Development
status: draft
---

*Notes from trying Microsoft Clarity on our own site, written from a short video walkthrough. Everything marked "observed" I watched happen on screen. Everything marked "unverified" I have not checked, and the list at the end says what still needs confirming before you rely on it.*

If you run a website you probably look at search data and traffic numbers. Clarity is a different kind of tool. It does not tell you how many people came. It shows you what individual visitors did once they arrived.

## What it records

Clarity is a Microsoft tool for tracking how a visitor interacts with a web page after they land on it. Two features matter here.

- **Session recordings.** You can replay a visit. In the replay the visitor's pointer moves around the page, the page scrolls, and you can see when they click a link and move to another page. **Observed:** I played back a recording of a visit to our own site and watched the cursor move, the page scroll, and a link click take the visitor to a new page.
- **Heat maps.** Clarity builds a heat map of activity on a page, so you can see which elements get clicked most. For a developer that is useful: you can make the popular elements easier to reach, or cut the number of clicks needed to complete something like a checkout.

It sits in the same family as Google Search Console and Google Analytics, which tell you how a site performs in search and how many people visit. Clarity goes a step further and shows behaviour on the page itself.

## The AI summary, and the slang toggle

Clarity can also generate "session insights": a written AI summary of what happened during a visit. **Observed:** the summary said where the visitor arrived from and which pages they hit.

There was also a button that rewrites the summary in Gen Z slang. We pressed it to see what it did. The rewritten summary of one of our own sessions described the visitor opening the nCrypt home page, leaving briefly, coming back and clicking through, looking at the CreatorOps page for a short time, returning to the home page, and ending the session on one product page without doing anything else.

The slang is a gimmick, but the plain summary underneath it is the real feature: it turns a recording you would have to sit and watch into a few sentences. That makes it much easier to skim many sessions, and much easier to see how closely one person's visit can be described.

## Why this is uncomfortable

It is a useful tool for SEO specialists and for people who work on the look and behaviour of a site. It is also spyware by another name: it watches what a visitor does, move by move. Every site that uses it can in principle replay your visit, and now summarise it.

## How a visitor can stop it

The tracking depends on a script that the page loads from Microsoft's servers, and that script then reports what you do. That gives you something to block.

- **Use a content blocker.** A normal ad blocker works by blocking the domains that tracking scripts load from. If the Clarity domain is blocked, the script does not load, so it cannot capture your activity. **Unverified:** I have not tested which blockers block Clarity out of the box, or which filter lists include its domain. Test it before you rely on it.
- **Block at the origin.** Blockers that work on the domain of the request, such as uBlock Origin, can be told to block the Clarity domain explicitly. The video also mentions Ghostery as a tool that does the same job. **Unverified:** the exact domain names Clarity uses, which you would need to add to a custom rule.
- **Check that it worked.** Open your browser's developer tools, look at the Network tab while you load a site that uses Clarity, and see whether the request to the Clarity script is blocked.

## What to do if you run a site

If you add Clarity to your own site, treat it as something visitors need to be told about.

1. Say in your privacy policy that you use session recording and heat mapping, and name the vendor.
2. Do not record pages where visitors type sensitive details such as payment or account information. **Unverified:** I have not read Clarity's own settings for masking sensitive content, so check what it masks by default and what you have to configure.
3. Check what the law requires where your visitors are. **Unverified:** I have not looked at consent requirements for this kind of tracking, and they differ by country.

## What I did not check

- Which blockers and filter lists block Clarity by default.
- The exact domains Clarity loads from.
- What Clarity masks by default, and how to change it.
- Whether the visitor in my recording could be identified, or whether Clarity stores anything that identifies them.
- Consent and disclosure rules in any jurisdiction.
- Whether the AI summary and slang feature are available on every Clarity plan.

None of those are small. Treat this as a first look at what the tool shows, not a privacy guide.
