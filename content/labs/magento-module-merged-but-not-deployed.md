---
title: 'Merged Is Not Deployed: The Magento Module That Never Reached the Server'
slug: magento-module-merged-but-not-deployed
description: 'A Magento tracking module was in git and enabled in config.php, but the live shop returned 404 for it. How it was found, deployed safely and checked.'
date: 2027-01-05
author: nCrypt Labs
category: Reliability
tags:
  - Magento
  - Deployment
  - Reliability
  - Docker
  - Self Hosting
status: draft
---

*An incident write-up from 23 December 2026. Anything I did not establish is marked as unverified.*

The repository for my Magento shop had a small custom module that loaded its analytics and chat tags. `config.php` listed the module as enabled. The live shop had never heard of it.

## The symptom

While auditing tracking tags across my sites, I looked at the shop's live HTML. There was no script tag for the module. Requesting the module's JavaScript file from the static folder returned 404.

## The misleading evidence

Everything in the repository said the module should be working:

- The module's code was committed.
- Its layout file added the script to every page's `head`.
- `config.php` had it set to `1`.

So the first reading was a stale cache or an unfinished static content deploy. My first pull request, which added Umami to the module, carried a warning that merging it would not start tracking, and suggested checking `module:status` and running the usual upgrade commands on the server.

## The cause

The shop's live application is not deployed from git. Merging changes the repository and nothing else.

The module was not on the server at all: its directory was missing, and the server's `config.php` did not list it. The deploy script I ran refuses to continue if either one is present, and it ran successfully.

Why it was never copied over, and how long it had been missing, I have not established. **Unverified.**

## The fix

I did not want to run a full upgrade and static content rebuild on a live shop to add one JavaScript file. The module has no database schema. So the fix was a one-time script that did only what was needed.

**Before changing anything, it checked that:**

- it was running as root on the expected host,
- the module really was absent from both the code directory and `config.php`,
- the storefront was healthy.

**Then it:**

1. Recorded the result of `setup:db:status`.
2. Backed up `config.php`.
3. Unpacked the module from a payload embedded in the script, after checking its SHA-256. A paste that damages the script stops here.
4. Added the module to `config.php` and ran a PHP syntax check on it.
5. Copied the JavaScript file into each locale's static folder.
6. Flushed the cache.

**Finally, it verified the result:**

- `setup:db:status` returned the same result as before,
- the home page now had the script tag,
- the file was served and contained the expected website ID.

From the point the changes began, any failure triggered a rollback that restored `config.php`, removed the new files and flushed the cache.

The shape of it:

```bash
set -Eeuo pipefail

[[ ! -e $MOD ]] || { echo 'STOP: module already present' >&2; exit 1; }
echo "$EXPECTED_SHA  $R/module.tgz" | sha256sum -c - >/dev/null || exit 1

rollback() {
  trap - ERR
  cp -a "$R/config.php.before" "$C"
  rm -rf "$MOD" "$STATIC"/*/Pull_Tracking
  mage cache:flush || true
  exit 1
}
trap rollback ERR

# ...install, then check the served page and file
```

Here `mage` is a small function that runs `bin/magento` inside the PHP container.

Copying static files by hand is a narrow shortcut. It suited a module made of configuration and one script. It is not a replacement for a proper deploy of anything with compiled assets, dependency injection changes or schema.

## What I took from it

- **Check what the server serves, not what the repository says.** One look at the page source and one request for the file showed the problem. The repository could not.
- **"Enabled" in git is a statement about git.** If deployment is a separate manual step, `config.php` in the repository tells you nothing about the server.
- **End a deploy with an outside check.** The script did not count as successful until the page carried the tag and the file came back over HTTP.

This check covers the tag being served. It does not show that events arrive in the analytics dashboard, which I have not confirmed.
