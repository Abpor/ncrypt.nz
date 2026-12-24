---
title: 'Self-hosted PrestaShop: great back end, broken storefront'
slug: self-hosted-prestashop-broken-storefront
description: 'We tried PrestaShop as a self-hosted online shop in 2025. The back end was simple and easy to follow, but an image type error stopped the storefront from loading.'
date: 2027-02-23
author: nCrypt Labs
category: Homelab
tags:
  - PrestaShop
  - ECommerce
  - Self Hosting
  - Troubleshooting
status: draft
---

We wanted to set up an online shop and host it ourselves. PrestaShop was one of the options we came across, so we gave it a go. We got as far as a working back end and a storefront that would not load.

This is a record of a failed attempt, recorded in 2025. We did not find a fix, but the symptoms and the things we ruled out may be useful if you hit the same error.

## The back end is good

The admin side loaded, and we liked it. It is very simple and very easy to follow.

## The storefront would not load

The shop itself was meant to live at the root of our domain. Instead of a store, that address gave us an error saying there was no image type for something (**unverified**: the full message is on screen, not read out in the video).

## What we tried

**Building the assets.** Searching for the error turned up advice that the assets need to be built first. One reply said, roughly, that we had forgotten to run this command:

```bash
make install
```

We ran it. It did do some compiling, but it also printed a run of errors, and the storefront still did not work. The video does not say what those errors were, so we can't tell whether the build finished properly.

**Regenerating thumbnails.** This did not seem to help either.

**Looking for updates.** We found no updates relating to the image type, and the other suggestions we were looking at did not seem relevant (**unverified**: the video does not say what they were).

## A separate SSL problem

We also ran into an SSL problem that caused redirects. We fixed that one, but did not record how. The image type error was still there afterwards.

## Where we left it

PrestaShop looks cool, but out of the box it did not work for us in 2025. That is one attempt at one install, not a verdict on every PrestaShop setup. With the storefront still down, we decided to look at alternatives. We had heard of a few others to try, but did not name them in the video.

If you are seeing the same error, the asset build is where we would look first. Ours printed errors, and we never resolved them.

## Needs checking before publishing

- **The exact error.** Copy the full image type message from the footage.
- **The command.** `make install` comes from speech-to-text. Confirm it against the screen, along with where it was run.
- **The build errors.** Check whether they are readable in the footage. They may explain the failure.
- **The install.** The PrestaShop version, the install method and the hosting setup were not stated.
- **The SSL fix.** Add what was changed, if anyone remembers.
- **The dismissed suggestions.** Check the footage for what they were.
- **Current behaviour.** The recording is from 2025, so check whether the problem still happens on a current release.
- **Screenshots.** The shop's domain may be visible in the footage. Blur it before using any stills.
