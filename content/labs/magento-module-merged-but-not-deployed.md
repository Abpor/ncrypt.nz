---
title: 'Merged Is Not Deployed: The Magento Module That Never Reached the Server'
slug: magento-module-merged-but-not-deployed
description: 'A Magento tracking module was in git and enabled in config.php, but the live shop returned 404 for it. The hunt, the wrong theory, and the script that fixed it.'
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

The module was committed. It was reviewed, merged and switched on in the config file. It had one job, which was to load the analytics and chat tags on my Magento shop.

I asked the shop for the module's JavaScript file, and the shop said 404.

It wasn't broken or misconfigured. As far as the live server was concerned, I had made the whole thing up.

## An audit nobody asked for

It was 23 December, a date when sensible people are wrapping things. I was going through my sites checking which tracking tags were really on them, because I had started moving to [Umami](https://github.com/umami-software/umami), a self-hosted analytics tool, and wanted to know what I was replacing.

The method was not sophisticated: fetch the page, look for the tag. For the shop, it amounts to this, with placeholder names here and throughout:

```bash
curl -fsSL https://shop.example.com/ | grep -i 'tracking' || echo 'nothing here'
```

Nothing there. So I tried the file itself. Magento serves a module's frontend files from a predictable path of theme, locale and module name:

```bash
curl -sS -o /dev/null -w '%{http_code}\n' \
  https://shop.example.com/static/frontend/Acme/storefront/en_US/Acme_Tracking/js/trackers.js
```

That was the 404. My shop had been running with no tracking tags at all, and it had been far too polite to mention it.

## The repository has an excellent alibi

I went to the repository expecting to find a typo. Instead I found a model citizen.

A small [Magento](https://github.com/magento/magento2) module needs surprisingly little. There's a `registration.php` to announce that it exists:

```php
<?php

use Magento\Framework\Component\ComponentRegistrar;

ComponentRegistrar::register(
    ComponentRegistrar::MODULE,
    'Acme_Tracking',
    __DIR__
);
```

There's an `etc/module.xml` to give it a name:

```xml
<?xml version="1.0"?>
<config xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
        xsi:noNamespaceSchemaLocation="urn:magento:framework:Module/etc/module.xsd">
    <module name="Acme_Tracking"/>
</config>
```

And there's a layout file, `view/frontend/layout/default.xml`, which puts the script in the `head` of every storefront page:

```xml
<?xml version="1.0"?>
<page xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
      xsi:noNamespaceSchemaLocation="urn:magento:framework:View/Layout/etc/page_configuration.xsd">
    <head>
        <script src="Acme_Tracking::js/trackers.js" defer="true"/>
    </head>
</page>
```

Finally, `app/etc/config.php` holds the list of modules Magento should load, where `1` means on:

```php
'modules' => [
    // ...a very long list...
    'Acme_Tracking' => 1,
],
```

All present. All correct. If this module were a suspect, it would have receipts, witnesses and a photo of itself at the restaurant.

## I blame the cache, as is tradition

When Magento doesn't show you something, the first theory is always the cache. The second is that somebody forgot to deploy the static content. Both theories are popular because they are so often right.

So I treated it as a stale shop. I opened a pull request adding Umami to the module, with a warning that merging it would not start tracking by itself. Then I suggested the traditional remedy, which looks something like this:

```bash
bin/magento module:status Acme_Tracking
bin/magento setup:upgrade
bin/magento setup:di:compile
bin/magento setup:static-content:deploy en_US
bin/magento cache:flush
```

Look at how close I was. I had written, in my own pull request, that merging would change nothing on the server. I just hadn't followed the thought to the end of its sentence.

The clues were already there, too. An unfinished static deploy explains a missing file, but not a missing script tag. A stale cache could explain the missing tag, but not the file. I could have blamed both at once, or I could have asked what single thing explains the pair.

## The server had never met this module

The shop isn't deployed from git.

That's it. That's the twist. Merging a pull request updates the repository, everyone feels productive, and the live application carries on exactly as it was. Getting code onto the server is a separate, manual step.

For this module, that step had never happened, or had been undone. The directory wasn't there. The server had its own copy of `config.php`, and the module wasn't in it. The file I'd been reading so carefully described a shop that existed only in git.

I still don't know why it was never copied across, or how long it had been missing. I have a leading suspect, but he writes these articles.

If your setup has the same gap, two read-only commands will show it. The first compares the enabled modules:

```bash
diff <(git show origin/main:app/etc/config.php) \
     <(ssh shop-host cat /srv/shop/src/app/etc/config.php)
```

The second lists custom code that is missing or different on the server. The `n` makes it a dry run, so nothing is copied:

```bash
rsync -rcni app/code/ shop-host:/srv/shop/src/app/code/
```

## One small file, one very live shop

Now I knew the problem, and the textbook answer was a full upgrade and static content rebuild. On a live shop. Two days before Christmas. To add one JavaScript file.

No, thank you.

This module had no database tables, no PHP classes to compile and no stylesheets. It was a few bits of configuration and a script. So I used a one-time deploy script that did only what was needed, and was deeply suspicious of everything, including me.

What follows is a tidied reconstruction, not the original line for line. The shop runs in Docker, so a small `mage` function saves a lot of typing:

```bash
#!/usr/bin/env bash
set -Eeuo pipefail

ROOT=/srv/shop/src            # Magento on the host
APP=/var/www/html             # the same folder inside the container
CONTAINER=shop-php
URL=https://shop.example.com
MODULE=Acme_Tracking
MOD=$ROOT/app/code/Acme/Tracking
C=$ROOT/app/etc/config.php
STATIC=$ROOT/pub/static/frontend/Acme/storefront
EXPECTED_HOST=shop-host
EXPECTED_SHA=PASTE_THE_SHA256_HERE
WEBSITE_ID=YOUR-WEBSITE-ID

stop() { echo "STOP: $*" >&2; exit 1; }
mage() { docker exec -u www-data "$CONTAINER" php "$APP/bin/magento" "$@"; }

db_status() {
  local rc=0
  mage setup:db:status >"$1" 2>&1 || rc=$?
  echo "exit=$rc" >>"$1"
}
```

## Rule one: assume I'm on the wrong server

Before touching anything, the script checks its surroundings. Is this root? Is this the right machine? Is the module truly absent? Is the shop healthy now, so that I don't get blamed for something that was already on fire?

```bash
[[ $EUID -eq 0 ]] || stop 'run this as root'
[[ $(hostname -s) == "$EXPECTED_HOST" ]] || stop 'wrong host'
[[ ! -e $MOD ]] || stop 'module directory already present'
if grep -q "'$MODULE'" "$C"; then stop 'module already in config.php'; fi
compgen -G "$STATIC/*/" >/dev/null || stop 'no locale folders found'
curl -fsS --max-time 30 -o /dev/null "$URL/" || stop 'shop is not healthy'
```

The "already present" checks did double duty. They stopped me overwriting something I didn't understand, and when the script ran past them, they confirmed the diagnosis. The module really wasn't there.

## Smuggling a module in through the clipboard

The module travelled inside the script itself, as a block of base64 text. To build that sort of payload, from the repository:

```bash
tar -C app/code/Acme -czf module.tgz Tracking
sha256sum module.tgz
base64 -w 76 module.tgz
```

The danger with pasting a wall of text into a terminal is that one lost character looks just like no lost characters. Hence the checksum:

```bash
R=$(mktemp -d /root/tracking-deploy.XXXXXX)

base64 -d >"$R/module.tgz" <<'PAYLOAD'
PASTE_THE_BASE64_HERE
PAYLOAD

echo "$EXPECTED_SHA  $R/module.tgz" | sha256sum -c - >/dev/null \
  || stop 'payload is damaged'

db_status "$R/db.before"
cp -a "$C" "$R/config.php.before"
```

A mangled paste stops there, with the shop untouched.

## Pack the parachute before jumping

Next comes the way back. From this point, a failed command restores `config.php`, removes what was added and flushes the cache:

```bash
rollback() {
  [[ $BASH_SUBSHELL -eq 0 ]] || exit 1   # let the main shell do it, once
  trap - ERR INT TERM
  set +e
  echo 'FAILED: rolling back' >&2
  cp -a "$R/config.php.before" "$C"
  rm -rf "$MOD" "$STATIC"/*/"$MODULE"
  mage cache:flush
  exit 1
}
trap rollback ERR INT TERM
```

That `rm -rf` deletes the module's code directory and its static files in every locale. It's only reasonable because the earlier checks proved that the code directory didn't exist before we started. Don't borrow it without borrowing them.

There's a trap inside the trap, too: `ERR` fires when a command fails, not when the script calls `exit`. After this line, calling my own tidy `stop` function would leave without rolling back. The later checks therefore have to be plain commands that are allowed to fail.

## The actual deploy, which is almost disappointing

After all that ceremony, the work is brief. Unpack the module, add it to `config.php`, check the file is still valid PHP, and copy the script into each locale:

```bash
mkdir -p "$(dirname "$MOD")"
tar -xzf "$R/module.tgz" --no-same-owner -C "$(dirname "$MOD")"
chown -R --reference="$C" "$MOD"

docker exec -u 0 "$CONTAINER" php -r '
  $file = $argv[1];
  $config = include $file;
  $config["modules"][$argv[2]] = 1;
  file_put_contents($file, "<?php\nreturn " . var_export($config, true) . ";\n");
' -- "$APP/app/etc/config.php" "$MODULE"

grep -q "'$MODULE'" "$C"
docker exec "$CONTAINER" php -l "$APP/app/etc/config.php"

for locale in "$STATIC"/*/; do
  mkdir -p "$locale$MODULE/js"
  cp "$MOD/view/frontend/web/js/trackers.js" "$locale$MODULE/js/"
  chown -R --reference="$C" "$locale$MODULE"
done

mage cache:flush
```

`cache:flush` empties Magento's whole cache storage, so the next few visitors get slower pages while it refills. If anything else shares that storage, its entries go too.

If your PHP is set never to recheck files for changes, it may also need a reload before it notices the new `config.php`.

And please don't adopt hand-copied static files as a lifestyle. It suited one script and some configuration. Anything with compiled styles, PHP classes, dependency injection or a database schema deserves a proper deploy.

## This time, ask the shop

The repository had already told me everything was fine once, so it didn't get a vote. The script finishes by behaving like a visitor:

```bash
db_status "$R/db.after"
cmp "$R/db.before" "$R/db.after"

html=$(curl -fsS --max-time 60 "$URL/")
js=$(grep -oE "https://[^\"]+/$MODULE/js/trackers(\.min)?\.js" <<<"$html" | head -n 1)
body=$(curl -fsS --max-time 30 "$js")
grep -qF "$WEBSITE_ID" <<<"$body"

trap - ERR INT TERM
echo "OK: $js is live. Backup kept in $R"
```

Is the database status the same as before? Does the home page have the tag? Does the file load, with the right website ID inside? Any "no" and the whole thing undoes itself.

There was no "no". The tag was on the page, the file was served, and the module finally existed somewhere other than my imagination.

A served tag isn't the same as a recorded visit, mind you. The last stop is the analytics dashboard, to see a pageview arrive. I hadn't confirmed that part when I wrote this, and after the week this module had, I'm not going to vouch for it on a hunch.

## What it says on the sticky note now

"Enabled" in git is a statement about git. If a person has to carry the code to the server, then sooner or later a person won't, and nothing in the repository will look any different.

So I check from the outside first now. It took two requests to learn what a careful reading of the repository never could have told me: the code was perfect, and it was at home.
